#!/usr/bin/env python3
"""
Merge open-license FreePats guitar & bass SF2 banks into a single GM-mapped
SF2 (programs 24-30, 33-34) and convert it to Ogg-compressed SF3 via Polyphone CLI.

Usage:
  python3 scripts/build-hd-soundfont.py \
    --sources-dir /path/to/extracted \
    --polyphone /path/to/polyphone \
    --out-dir apps/mobile/public/alphatab/soundfont \
    --out-name vgtab-guitars-hd \
    --quality 1

Preset mapping (Bank 0):
  24: Nylon / Classical   (SpanishClassicalGuitar-20190618, CC0)
  25: Steel Acoustic      (FSS-SteelStringGuitar-20200521, GPLv3+ w/ SF exception)
  26: Jazz Electric       (EGuitarFSBS-jazz bridge small 20260807, CC0)
  27: Clean Electric      (EGuitarFSBS-clean bridge small 20260807, CC0)
  28: Muted / DI Electric (EGuitarFSBS-direct bridge 20220911, shared inst, CC0)
  29: Overdrive DI        (EGuitarFSBS-direct bridge 20220911, shared inst, CC0)
  30: Lead DI             (EGuitarFSBS-direct bridge 20220911, shared inst, CC0)
  33: Fingered Bass       (FingerBassYR 20190930, CC0)
  34: Picked Bass         (PickedBassYR 20190930, CC0)
"""

from __future__ import annotations

import argparse
import glob
import os
import shutil
import struct
import subprocess
import tempfile
from typing import Dict, List, Optional, Tuple

import numpy as np


def pad_even(data: bytes) -> bytes:
    return data + (b"\x00" if len(data) % 2 == 1 else b"")


def chunk(cid: bytes, payload: bytes) -> bytes:
    return cid + struct.pack("<I", len(payload)) + pad_even(payload)


def str_chunk(cid: bytes, text: str) -> bytes:
    """SF2 INFO string chunk: null-terminated and padded with NUL to even ckSize."""
    raw = text.encode("ascii", errors="replace") + b"\x00"
    if len(raw) % 2 == 1:
        raw += b"\x00"
    return cid + struct.pack("<I", len(raw)) + raw


def list_chunk(ltype: bytes, body: bytes) -> bytes:
    return chunk(b"LIST", ltype + body)


def fixed_name(text: str, length: int = 20) -> bytes:
    raw = text.encode("ascii", errors="replace")[: length - 1]
    return raw.ljust(length, b"\x00")


def parse_sf2(path: str) -> Dict[str, bytes]:
    chunks: Dict[str, bytes] = {}
    with open(path, "rb") as f:
        riff, size, form = struct.unpack("<4sI4s", f.read(12))
        if riff != b"RIFF" or form != b"sfbk":
            raise ValueError(f"Not a valid SF2 file: {path}")
        end = 12 + size - 4
        while f.tell() < end:
            hdr = f.read(8)
            if len(hdr) < 8:
                break
            cid, csz = struct.unpack("<4sI", hdr)
            pos = f.tell()
            if cid == b"LIST":
                _ = f.read(4)
                lend = pos + csz
                while f.tell() < lend:
                    sh = f.read(8)
                    if len(sh) < 8:
                        break
                    scid, scsz = struct.unpack("<4sI", sh)
                    spos = f.tell()
                    chunks[scid.decode("ascii")] = f.read(scsz)
                    f.seek(spos + scsz + (scsz & 1))
            f.seek(pos + csz + (csz & 1))
    return chunks


def unpack_gens(raw: bytes) -> List[Tuple[int, int]]:
    return [struct.unpack("<Hh", raw[i : i + 4]) for i in range(0, len(raw), 4)]


def pack_gens(gens: List[Tuple[int, int]]) -> bytes:
    return b"".join(struct.pack("<Hh", op, amt) for op, amt in gens)


def unpack_bags(raw: bytes) -> List[Tuple[int, int]]:
    return [struct.unpack("<HH", raw[i : i + 4]) for i in range(0, len(raw), 4)]


def unpack_shdrs(raw: bytes) -> List[dict]:
    out = []
    for i in range(0, len(raw) - 46, 46):
        name_b = raw[i : i + 20]
        name = name_b.split(b"\x00", 1)[0].decode("latin1")
        st, en, lst, len_, sr, op, pc, link, stype = struct.unpack(
            "<IIIIIBbHH", raw[i + 20 : i + 46]
        )
        out.append(
            {
                "name": name,
                "start": st,
                "end": en,
                "loop_start": lst,
                "loop_end": len_,
                "sample_rate": sr,
                "original_pitch": op,
                "pitch_correction": pc,
                "sample_link": link,
                "sample_type": stype,
            }
        )
    return out


def trim_pcm_if_unlooped(
    pcm: np.ndarray,
    sr: int,
    max_sec: Optional[float],
    looped: bool,
    fade_sec: float = 0.35,
) -> np.ndarray:
    if looped or max_sec is None or sr <= 0:
        return pcm
    max_samples = int(max_sec * sr)
    if len(pcm) <= max_samples:
        return pcm
    trimmed = pcm[:max_samples].astype(np.float32)
    fade_len = min(len(trimmed) // 4, int(fade_sec * sr))
    if fade_len > 0:
        trimmed[-fade_len:] *= np.linspace(1.0, 0.0, fade_len, dtype=np.float32)
    return np.clip(trimmed, -32768, 32767).astype("<i2")


class Sf2Merger:
    def __init__(self) -> None:
        self.smpl_parts: List[bytes] = []
        self.sample_cursor: int = 0  # in 16-bit samples
        self.shdrs: List[dict] = []
        self.igen: List[Tuple[int, int]] = []
        self.ibag: List[Tuple[int, int]] = []
        self.imod: bytes = b""
        self.inst: List[Tuple[str, int]] = []
        self.pgen: List[Tuple[int, int]] = []
        self.pbag: List[Tuple[int, int]] = []
        self.pmod: bytes = b""
        self.phdr: List[Tuple[str, int, int, int]] = []

    def add_instrument_from_sf2(
        self,
        sf2_path: str,
        inst_name: str,
        max_sample_sec: Optional[float] = None,
        collapse_fsbs_direct_rr: bool = False,
    ) -> int:
        c = parse_sf2(sf2_path)
        src_smpl = np.frombuffer(c["smpl"], dtype="<i2")
        src_shdrs = unpack_shdrs(c["shdr"])
        src_ibags = unpack_bags(c["ibag"])
        src_igens = unpack_gens(c["igen"])

        # Collect instrument zones (preserving optional global zone 0)
        raw_zones: List[List[Tuple[int, int]]] = []
        for z in range(len(src_ibags) - 1):
            g0 = src_ibags[z][0]
            g1 = src_ibags[z + 1][0]
            raw_zones.append(src_igens[g0:g1])

        if collapse_fsbs_direct_rr:
            # Collapse FreePats FSBS direct's 1-velocity-step fake round-robin
            # slices into 2 clean velocity layers (soft: 0..92, hard: 93..127)
            # using take `_01` only, preventing 4x duplicate bloat.
            filtered: List[List[Tuple[int, int]]] = []
            seen = set()
            for gens in raw_zones:
                gmap = dict(gens)
                if 53 not in gmap:
                    filtered.append(gens)
                    continue
                sname = src_shdrs[gmap[53]]["name"]
                if not sname.endswith("_01"):
                    continue
                kr = gmap.get(43, 0)
                is_soft = "_soft_" in sname
                key = (kr, is_soft)
                if key in seen:
                    continue
                seen.add(key)
                lo, hi = (0, 92) if is_soft else (93, 127)
                new_vel = struct.unpack("<h", struct.pack("<BB", lo, hi))[0]
                new_gens = [
                    (op, new_vel if op == 44 else amt) for op, amt in gens
                ]
                if 44 not in gmap:
                    new_gens.insert(0, (44, new_vel))
                filtered.append(new_gens)
            raw_zones = filtered

        # Determine which samples are referenced and whether any zone loops them
        used_samples: Dict[int, bool] = {}
        global_looped = False
        for z_idx, gens in enumerate(raw_zones):
            gmap = dict(gens)
            if 53 not in gmap:
                if z_idx == 0 and gmap.get(54, 0) in (1, 3):
                    global_looped = True
                continue
            sid = gmap[53]
            zone_looped = global_looped or (gmap.get(54, 0) in (1, 3))
            used_samples[sid] = used_samples.get(sid, False) or zone_looped

        # Copy used samples with 46-sample zero padding (SF2 spec 7.10)
        sample_remap: Dict[int, int] = {}
        for old_sid in sorted(used_samples.keys()):
            sh = src_shdrs[old_sid]
            pcm = src_smpl[sh["start"] : sh["end"]]
            looped = used_samples[old_sid]
            pcm = trim_pcm_if_unlooped(pcm, sh["sample_rate"], max_sample_sec, looped)
            new_start = self.sample_cursor
            new_end = new_start + len(pcm)
            # Clamp loop bounds safely if unlooped sample was trimmed
            old_ls = max(0, sh["loop_start"] - sh["start"])
            old_le = max(0, sh["loop_end"] - sh["start"])
            if not looped and (old_le > len(pcm) or old_ls >= len(pcm)):
                new_ls = new_start + min(len(pcm) - 1, max(0, old_ls)) if len(pcm) > 0 else new_start
                new_le = new_end
            else:
                new_ls = new_start + min(old_ls, len(pcm))
                new_le = new_start + min(old_le, len(pcm))
            self.smpl_parts.append(pcm.tobytes())
            self.smpl_parts.append(b"\x00\x00" * 46)
            self.sample_cursor = new_end + 46

            new_sid = len(self.shdrs)
            sample_remap[old_sid] = new_sid
            self.shdrs.append(
                {
                    "name": sh["name"],
                    "start": new_start,
                    "end": new_end,
                    "loop_start": new_ls,
                    "loop_end": new_le,
                    "sample_rate": sh["sample_rate"],
                    "original_pitch": sh["original_pitch"],
                    "pitch_correction": sh["pitch_correction"],
                    "sample_link": 0,
                    "sample_type": 1,  # monoSample
                }
            )

        inst_idx = len(self.inst)
        inst_bag_start = len(self.ibag)
        self.inst.append((inst_name, inst_bag_start))

        for gens in raw_zones:
            remapped: List[Tuple[int, int]] = []
            for op, amt in gens:
                if op == 53:
                    remapped.append((53, sample_remap[amt]))
                else:
                    remapped.append((op, amt))
            self.ibag.append((len(self.igen), 0))
            self.igen.extend(remapped)

        return inst_idx

    def add_preset(self, name: str, bank: int, program: int, inst_idx: int) -> None:
        pbag_start = len(self.pbag)
        self.phdr.append((name, program, bank, pbag_start))
        self.pbag.append((len(self.pgen), 0))
        # keyRange 0..127 + velRange 0..127 + instrument generator (41)
        self.pgen.append((41, inst_idx))

    def build_bytes(self) -> bytes:
        # INFO list
        info = b"".join(
            [
                chunk(b"ifil", struct.pack("<HH", 2, 1)),
                str_chunk(b"isng", "EMU8000"),
                str_chunk(b"INAM", "VGTab Guitars HD"),
                str_chunk(
                    b"ICMT",
                    "Bundled guitar & bass layer for VGTab (FreePats CC0 + FSS GPLv3+ SF exception). See SOUNDFONT_LICENSES.txt.",
                ),
            ]
        )
        sdta = chunk(b"smpl", b"".join(self.smpl_parts))

        # Terminators per SF2 spec
        phdr_b = b"".join(
            struct.pack("<20sHHHIII", fixed_name(n), prog, bank, pbag_i, 0, 0, 0)
            for n, prog, bank, pbag_i in self.phdr
        ) + struct.pack("<20sHHHIII", b"EOP" + b"\x00" * 17, 0, 0, len(self.pbag), 0, 0, 0)

        pbag_b = b"".join(
            struct.pack("<HH", gi, mi) for gi, mi in self.pbag
        ) + struct.pack("<HH", len(self.pgen), 0)

        pmod_b = b"\x00" * 10
        pgen_b = pack_gens(self.pgen) + struct.pack("<HH", 0, 0)

        inst_b = b"".join(
            struct.pack("<20sH", fixed_name(n), ibag_i) for n, ibag_i in self.inst
        ) + struct.pack("<20sH", b"EOI" + b"\x00" * 17, len(self.ibag))

        ibag_b = b"".join(
            struct.pack("<HH", gi, mi) for gi, mi in self.ibag
        ) + struct.pack("<HH", len(self.igen), 0)

        imod_b = b"\x00" * 10
        igen_b = pack_gens(self.igen) + struct.pack("<HH", 0, 0)

        shdr_b = b"".join(
            struct.pack(
                "<20sIIIIIBbHH",
                fixed_name(s["name"]),
                s["start"],
                s["end"],
                s["loop_start"],
                s["loop_end"],
                s["sample_rate"],
                s["original_pitch"],
                s["pitch_correction"],
                s["sample_link"],
                s["sample_type"],
            )
            for s in self.shdrs
        ) + struct.pack("<20sIIIIIBbHH", b"EOS" + b"\x00" * 17, 0, 0, 0, 0, 0, 0, 0, 0, 0)

        pdta = b"".join(
            [
                chunk(b"phdr", phdr_b),
                chunk(b"pbag", pbag_b),
                chunk(b"pmod", pmod_b),
                chunk(b"pgen", pgen_b),
                chunk(b"inst", inst_b),
                chunk(b"ibag", ibag_b),
                chunk(b"imod", imod_b),
                chunk(b"igen", igen_b),
                chunk(b"shdr", shdr_b),
            ]
        )

        body = b"sfbk" + list_chunk(b"INFO", info) + list_chunk(b"sdta", sdta) + list_chunk(b"pdta", pdta)
        return b"RIFF" + struct.pack("<I", len(body)) + body


def find_one(root: str, pattern: str) -> str:
    matches = glob.glob(os.path.join(root, pattern), recursive=True)
    if not matches:
        raise FileNotFoundError(f"Could not find {pattern} under {root}")
    return matches[0]


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--sources-dir", required=True)
    parser.add_argument("--polyphone", required=True)
    parser.add_argument("--out-dir", required=True)
    parser.add_argument("--out-name", default="vgtab-guitars-hd")
    parser.add_argument("--quality", default="1", choices=["0", "1", "2"])
    args = parser.parse_args()

    nylon_sf2 = find_one(args.sources_dir, "**/SpanishClassicalGuitar-*.sf2")
    steel_sf2 = find_one(args.sources_dir, "**/FSS-SteelStringGuitar-*.sf2")
    jazz_sf2 = find_one(args.sources_dir, "**/EGuitarFSBS-jazz*.sf2")
    clean_sf2 = find_one(args.sources_dir, "**/EGuitarFSBS-clean*.sf2")
    direct_sf2 = find_one(args.sources_dir, "**/EGuitarFSBS-direct*.sf2")
    finger_bass_sf2 = find_one(args.sources_dir, "**/FingerBassYR*.sf2")
    picked_bass_sf2 = find_one(args.sources_dir, "**/PickedBassYR*.sf2")

    merger = Sf2Merger()

    i_nylon = merger.add_instrument_from_sf2(nylon_sf2, "Spanish Classical", max_sample_sec=6.5)
    i_steel = merger.add_instrument_from_sf2(steel_sf2, "Steel String", max_sample_sec=6.5)
    i_jazz = merger.add_instrument_from_sf2(jazz_sf2, "Electric Jazz")
    i_clean = merger.add_instrument_from_sf2(clean_sf2, "Electric Clean")
    i_direct = merger.add_instrument_from_sf2(
        direct_sf2,
        "Electric Direct DI",
        max_sample_sec=6.0,
        collapse_fsbs_direct_rr=True,
    )
    i_fbass = merger.add_instrument_from_sf2(finger_bass_sf2, "Finger Bass YR")
    i_pbass = merger.add_instrument_from_sf2(picked_bass_sf2, "Picked Bass YR")

    merger.add_preset("Nylon Guitar", 0, 24, i_nylon)
    merger.add_preset("Steel Guitar", 0, 25, i_steel)
    merger.add_preset("Jazz Guitar", 0, 26, i_jazz)
    merger.add_preset("Clean Guitar", 0, 27, i_clean)
    merger.add_preset("Muted DI Guitar", 0, 28, i_direct)
    merger.add_preset("Overdrive DI", 0, 29, i_direct)
    merger.add_preset("Lead DI", 0, 30, i_direct)
    merger.add_preset("Fingered Bass", 0, 33, i_fbass)
    merger.add_preset("Picked Bass", 0, 34, i_pbass)

    os.makedirs(args.out_dir, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="vgtab_sf2_") as tmpdir:
        merged_sf2 = os.path.join(tmpdir, f"{args.out_name}.sf2")
        data = merger.build_bytes()
        with open(merged_sf2, "wb") as f:
            f.write(data)
        print(
            f"Merged SF2: {len(data) / 1e6:.2f} MB, "
            f"{len(merger.shdrs)} samples, {len(merger.inst)} instruments, {len(merger.phdr)} presets"
        )

        # Remove existing target so Polyphone writes a fresh file cleanly
        out_dir_abs = os.path.abspath(args.out_dir)
        target_sf3 = os.path.join(out_dir_abs, f"{args.out_name}.sf3")
        if os.path.exists(target_sf3):
            os.remove(target_sf3)

        cmd = [
            args.polyphone,
            "-2",
            "-i",
            merged_sf2,
            "-d",
            out_dir_abs,
            "-o",
            args.out_name,
            "-c",
            args.quality,
        ]
        print("Running Polyphone:", " ".join(cmd))
        res = subprocess.run(cmd, capture_output=True, text=True)
        print(res.stdout)
        if res.stderr:
            print(res.stderr)
        if res.returncode != 0 or not os.path.exists(target_sf3):
            raise RuntimeError(f"Polyphone conversion failed (rc={res.returncode})")
        print(f"Wrote {target_sf3}: {os.path.getsize(target_sf3) / 1e6:.2f} MB")


if __name__ == "__main__":
    main()
