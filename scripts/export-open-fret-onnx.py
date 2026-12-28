#!/usr/bin/env python3
"""Export `mylonasc/open-fret-tab` (PyTorch T5-Tiny) to ONNX for VGTab Phase 3.

Usage:
    pip install torch transformers onnx optimum[onnxruntime]
    python3 scripts/export-open-fret-onnx.py --out ./open-fret-onnx

Outputs (copy/import into VGTab Settings -> Offline AI Models):
    - fretting_t5_encoder.onnx
    - fretting_t5_decoder.onnx
    - tokenizer.json

Licensing note:
    See https://huggingface.co/mylonasc/open-fret-tab for dataset provenance
    caveats before redistributing exported weights.
"""

from __future__ import annotations

import argparse
import shutil
from pathlib import Path

import torch
from transformers import AutoModelForSeq2SeqLM, AutoTokenizer


class DecoderWrapper(torch.nn.Module):
    def __init__(self, model: torch.nn.Module) -> None:
        super().__init__()
        self.decoder = model.decoder
        self.lm_head = model.lm_head
        self.model_dim = model.config.d_model
        self.tie_word_embeddings = getattr(model.config, "tie_word_embeddings", True)

    def forward(
        self,
        decoder_input_ids: torch.Tensor,
        encoder_hidden_states: torch.Tensor,
    ) -> torch.Tensor:
        out = self.decoder(
            input_ids=decoder_input_ids,
            encoder_hidden_states=encoder_hidden_states,
        )
        seq = out.last_hidden_state
        if self.tie_word_embeddings:
            seq = seq * (self.model_dim ** -0.5)
        return self.lm_head(seq)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default="mylonasc/open-fret-tab")
    parser.add_argument("--out", default="./open-fret-onnx")
    args = parser.parse_args()

    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)

    print(f"Loading {args.model} ...")
    tokenizer = AutoTokenizer.from_pretrained(args.model)
    model = AutoModelForSeq2SeqLM.from_pretrained(args.model).eval()

    # Export encoder
    dummy_ids = torch.ones((1, 16), dtype=torch.long)
    encoder_path = out_dir / "fretting_t5_encoder.onnx"
    torch.onnx.export(
        model.encoder,
        (dummy_ids,),
        str(encoder_path),
        input_names=["input_ids"],
        output_names=["last_hidden_state"],
        dynamic_axes={
            "input_ids": {0: "batch", 1: "seq"},
            "last_hidden_state": {0: "batch", 1: "seq"},
        },
        opset_version=17,
    )
    print(f"Wrote {encoder_path}")

    # Export greedy autoregressive decoder (no KV cache for minimal graph complexity)
    with torch.no_grad():
        enc_hidden = model.encoder(input_ids=dummy_ids).last_hidden_state
    dummy_dec_ids = torch.zeros((1, 4), dtype=torch.long)
    decoder_wrapper = DecoderWrapper(model).eval()
    decoder_path = out_dir / "fretting_t5_decoder.onnx"
    torch.onnx.export(
        decoder_wrapper,
        (dummy_dec_ids, enc_hidden),
        str(decoder_path),
        input_names=["decoder_input_ids", "encoder_hidden_states"],
        output_names=["logits"],
        dynamic_axes={
            "decoder_input_ids": {0: "batch", 1: "dec_seq"},
            "encoder_hidden_states": {0: "batch", 1: "enc_seq"},
            "logits": {0: "batch", 1: "dec_seq"},
        },
        opset_version=17,
    )
    print(f"Wrote {decoder_path}")

    tok_path = out_dir / "tokenizer.json"
    tokenizer.save_pretrained(str(out_dir))
    if not tok_path.exists():
        raise RuntimeError("tokenizer.json was not written by save_pretrained()")
    print(f"Wrote {tok_path}")


if __name__ == "__main__":
    main()
