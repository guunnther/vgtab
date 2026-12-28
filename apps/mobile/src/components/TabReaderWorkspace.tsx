import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { getDifficultyLabel, isAlphaTabScoreFormat, parseAsciiTab } from '@vgtab/shared';
import { AsciiEditModal } from '@/components/AsciiEditModal';
import { AsciiTabReader, type AsciiTabReaderHandle } from '@/components/AsciiTabReader';
import { ExportSheetModal } from '@/components/ExportSheetModal';
import { GuitarProViewer, type GuitarProViewerHandle } from '@/components/GuitarProViewer';
import { MasterySetlistSheet } from '@/components/MasterySetlistSheet';
import {
  ReferenceAudioPanel,
  type ReferenceAudioPanelHandle,
} from '@/components/ReferenceAudioPanel';
import { TabNotesSheet } from '@/components/TabNotesSheet';
import { useLibrary } from '@/context/LibraryContext';
import { usePersonalOverrides } from '@/context/PersonalOverridesContext';
import { useReaderPrefs } from '@/context/ReaderPrefsContext';
import { useLayoutMode } from '@/hooks/useLayoutMode';
import { fetchTabDetail, getLocalFixtureBinary, resolveScoreDownloadUrl } from '@/lib/api';
import {
  EXPORT_MIME_TYPES,
  exportBase64File,
  exportTextFile,
  sanitizeExportSlug,
  type ExportFormat,
} from '@/lib/exportFile';
import type { TabPersonalPrefs } from '@/lib/overridesStorage';
import { MASTERY_META } from '@/lib/repertoireHelpers';
import {
  getConsoleBadgeStyle,
  getDifficultyBadgeStyle,
} from '@/theme/tokens';

const PRACTICE_SESSION_MS = 20_000;

interface TabReaderWorkspaceProps {
  tabId: string;
  /** True when rendered inside the wide-screen Master-Detail Browse preview pane. */
  embedded?: boolean;
  onOpenFullStudio?: () => void;
}

/**
 * Reusable Tab Reader workspace shared by `/tab/[id]` (with 2-pane Studio on >= 600dp)
 * and the Master-Detail Browse preview pane on wide (>= 920dp) viewports.
 */
export function TabReaderWorkspace({
  tabId,
  embedded = false,
  onOpenFullStudio,
}: TabReaderWorkspaceProps) {
  const { isStudioLayout, studioPanelWidth } = useLayoutMode();
  const useStudioPanel = !embedded && isStudioLayout;

  const {
    isFavorite,
    toggleFavorite,
    getOfflineTab,
    getOfflineBinary,
    practiceLog,
    setlists,
    recordTabOpen,
    recordPracticeSession,
  } = useLibrary();
  const {
    hydrated: overridesHydrated,
    getPrefs,
    savePrefs,
    loadEditedContent,
    saveEditedContent,
    revertEdit,
  } = usePersonalOverrides();
  const { palette, isDarkMode } = useReaderPrefs();

  const offlineTab = tabId ? getOfflineTab(tabId) : null;
  const [localBinary, setLocalBinary] = useState<string | null>(null);
  const [editedRawContent, setEditedRawContent] = useState<string | null>(null);
  const [editLoaded, setEditLoaded] = useState(false);

  const [exportOpen, setExportOpen] = useState(false);
  const [exportingFormat, setExportingFormat] = useState<ExportFormat | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [masteryOpen, setMasteryOpen] = useState(false);

  const [inlineNoteDraft, setInlineNoteDraft] = useState('');
  const [noteSavedFlash, setNoteSavedFlash] = useState(false);

  const asciiRef = useRef<AsciiTabReaderHandle>(null);
  const gpRef = useRef<GuitarProViewerHandle>(null);
  const refAudioRef = useRef<ReferenceAudioPanelHandle>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['tab-detail', tabId],
    queryFn: () => fetchTabDetail(tabId),
    enabled:
      Boolean(tabId) &&
      !offlineTab?.rawContent &&
      !offlineTab?.fileUrl &&
      !tabId.startsWith('import:'),
  });

  const tab = offlineTab ?? data?.tab ?? null;
  const tabPrefs = tabId ? getPrefs(tabId) : undefined;
  const hasNotes = Boolean(tabPrefs?.notes?.trim());
  const hasCustomEdit = Boolean(tabPrefs?.hasCustomEdit);
  const isScore = tab ? isAlphaTabScoreFormat(tab.format) : false;

  useEffect(() => {
    setInlineNoteDraft(tabPrefs?.notes ?? '');
    setNoteSavedFlash(false);
  }, [tabId, tabPrefs?.notes]);

  // Load local GP/MusicXML/CapXML binary when applicable
  useEffect(() => {
    let active = true;
    setLocalBinary(null);
    if (tab && isAlphaTabScoreFormat(tab.format) && tab.format !== 'tex') {
      const embeddedBin = getLocalFixtureBinary(tab.id);
      if (embeddedBin) {
        setLocalBinary(embeddedBin);
        return;
      }
      getOfflineBinary(tab.id).then((b64) => {
        if (active && b64) setLocalBinary(b64);
      });
    }
    return () => {
      active = false;
    };
  }, [tab?.id, tab?.format, getOfflineBinary]);

  // Load forked ASCII edit text when `hasCustomEdit` is set
  useEffect(() => {
    let active = true;
    if (!overridesHydrated) {
      setEditLoaded(false);
      return;
    }
    if (!tabId || !tabPrefs?.hasCustomEdit) {
      setEditedRawContent(null);
      setEditLoaded(true);
      return;
    }
    setEditLoaded(false);
    loadEditedContent(tabId)
      .then((text) => {
        if (active) setEditedRawContent(text);
      })
      .finally(() => {
        if (active) setEditLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [overridesHydrated, tabId, tabPrefs?.hasCustomEdit, loadEditedContent]);

  // Record tab open once per tab visit
  const openedTabIdRef = useRef<string | null>(null);
  const sessionRecordedRef = useRef(false);
  const practiceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestTempoPctRef = useRef<number>(100);
  const currentTabRef = useRef(tab);
  currentTabRef.current = tab;

  useEffect(() => {
    if (tab && openedTabIdRef.current !== tab.id) {
      openedTabIdRef.current = tab.id;
      sessionRecordedRef.current = false;
      void recordTabOpen(tab);
    }
  }, [tab, recordTabOpen]);

  useEffect(() => {
    return () => {
      if (practiceTimerRef.current) {
        clearTimeout(practiceTimerRef.current);
        practiceTimerRef.current = null;
      }
    };
  }, []);

  const handlePracticeStateChange = useCallback(
    (isActive: boolean, tempoPct: number) => {
      latestTempoPctRef.current = tempoPct;
      if (isActive) {
        refAudioRef.current?.pause();
      }
      if (sessionRecordedRef.current) return;
      if (!isActive) {
        if (practiceTimerRef.current) {
          clearTimeout(practiceTimerRef.current);
          practiceTimerRef.current = null;
        }
        return;
      }
      if (!practiceTimerRef.current) {
        practiceTimerRef.current = setTimeout(() => {
          practiceTimerRef.current = null;
          if (!sessionRecordedRef.current && currentTabRef.current) {
            sessionRecordedRef.current = true;
            void recordPracticeSession(currentTabRef.current, latestTempoPctRef.current);
          }
        }, PRACTICE_SESSION_MS);
      }
    },
    [recordPracticeSession],
  );

  const handlePrefsChange = useCallback(
    (patch: Partial<Omit<TabPersonalPrefs, 'tabId'>>) => {
      if (tabId) savePrefs(tabId, patch);
    },
    [tabId, savePrefs],
  );

  const handleSaveInlineNote = useCallback(() => {
    if (!tabId) return;
    savePrefs(tabId, { notes: inlineNoteDraft });
    setNoteSavedFlash(true);
    setTimeout(() => setNoteSavedFlash(false), 1500);
  }, [tabId, inlineNoteDraft, savePrefs]);

  const handleExport = useCallback(
    async (format: ExportFormat) => {
      if (!tab) return;
      setExportingFormat(format);
      setExportError(null);
      try {
        const slug = sanitizeExportSlug(tab.songTitle);
        const filename = `${slug}.${format}`;
        const mimeType = EXPORT_MIME_TYPES[format];
        const tabIsScore = isAlphaTabScoreFormat(tab.format);

        if (format === 'tex') {
          let texText: string | null = null;
          if (tab.format === 'tex') {
            texText = tab.rawContent;
          } else if (!tabIsScore) {
            texText = asciiRef.current?.getAlphaTex() ?? null;
          } else {
            texText = (await gpRef.current?.exportScore('tex')) ?? null;
          }
          if (!texText) throw new Error('No alphaTex content available to export.');
          await exportTextFile({ text: texText, filename, mimeType });
        } else {
          const base64 = tabIsScore
            ? await gpRef.current?.exportScore(format)
            : await asciiRef.current?.exportScore(format);
          if (!base64) throw new Error('Score engine is not ready to export yet.');
          await exportBase64File({ base64, filename, mimeType });
        }
        setExportOpen(false);
      } catch (err) {
        setExportError(err instanceof Error ? err.message : 'Export failed.');
      } finally {
        setExportingFormat(null);
      }
    },
    [tab],
  );

  const waitingForPrefs = Boolean(tab) && (!overridesHydrated || (!isScore && !editLoaded));
  const activeAsciiContent =
    editedRawContent ?? tab?.rawContent ?? 'No ASCII tablature content available.';

  const suggestedSections = useMemo(() => {
    if (!tab || isScore) return [];
    const blocks = parseAsciiTab(activeAsciiContent);
    const seen = new Set<string>();
    const out: string[] = [];
    for (const block of blocks) {
      if (block.type !== 'text') continue;
      for (const line of block.lines) {
        const trimmed = line.trim();
        const isBracket = trimmed.startsWith('[') && trimmed.endsWith(']');
        const isNamed = /^(Intro|Verse|Chorus|Bridge|Outro|Solo|Main Theme|Part \d+)/i.test(trimmed);
        if (!isBracket && !isNamed) continue;
        const clean = trimmed.replace(/^\[|\]$/g, '').trim();
        const key = clean.toLowerCase();
        if (!clean || seen.has(key)) continue;
        seen.add(key);
        out.push(clean);
        if (out.length >= 12) return out;
      }
    }
    return out;
  }, [tab, isScore, activeAsciiContent]);

  const handleBeforeRefAudioPlay = useCallback(() => {
    asciiRef.current?.pause();
    gpRef.current?.pause();
  }, []);

  const handleJumpToSection = useCallback((label: string) => {
    asciiRef.current?.scrollToSection(label);
  }, []);

  const favored = tab ? isFavorite(tab.id) : false;
  const practiceRecord = tab ? practiceLog[tab.id] : undefined;
  const masteryMeta = practiceRecord?.mastery ? MASTERY_META[practiceRecord.mastery] : null;
  const inSetlistsCount = tab
    ? setlists.filter((sl) => sl.tabIds.includes(tab.id)).length
    : 0;

  const headerInfo = tab ? (
    <View
      style={[
        styles.metaCard,
        { backgroundColor: palette.surface, borderColor: palette.border },
      ]}
    >
      <View style={styles.badgeRow}>
        <View style={styles.leftBadges}>
          <View
            style={[
              styles.consoleBadge,
              {
                backgroundColor: getConsoleBadgeStyle(tab.console).bg,
                borderColor: getConsoleBadgeStyle(tab.console).border,
              },
            ]}
          >
            <Text
              style={[
                styles.consoleText,
                { color: getConsoleBadgeStyle(tab.console).fg },
              ]}
            >
              {tab.console}
            </Text>
          </View>
          {hasCustomEdit ? (
            <View
              style={[
                styles.editedBadge,
                { backgroundColor: palette.accentSoft, borderColor: palette.accent },
              ]}
            >
              <Text style={[styles.editedText, { color: palette.accent }]}>Edited</Text>
            </View>
          ) : null}
        </View>
        <Text style={[styles.tuningText, { color: palette.textMuted }]}>
          {tab.tuning}
        </Text>
      </View>

      <Text style={[styles.songTitle, { color: palette.text }]}>{tab.songTitle}</Text>
      <Text style={[styles.gameTitle, { color: palette.accent }]}>{tab.game}</Text>

      {tab.difficulty !== null || tab.qualityRating !== null ? (
        <View style={styles.ratingsRow}>
          {tab.difficulty !== null && tab.difficulty !== undefined ? (
            <View
              style={[
                styles.ratingPill,
                {
                  backgroundColor: getDifficultyBadgeStyle(tab.difficulty).bg,
                  borderColor: getDifficultyBadgeStyle(tab.difficulty).border,
                  borderStyle: tab.difficultyEstimated ? 'dashed' : 'solid',
                },
              ]}
            >
              <Text
                style={[
                  styles.ratingText,
                  { color: getDifficultyBadgeStyle(tab.difficulty).fg },
                ]}
              >
                {tab.difficultyEstimated ? 'Est. Difficulty: ~' : 'Difficulty: '}
                {tab.difficulty.toFixed(1)} ({getDifficultyLabel(tab.difficulty)})
              </Text>
            </View>
          ) : null}

          {tab.qualityRating !== null && tab.qualityRating !== undefined ? (
            <View style={styles.qualityPill}>
              <Ionicons name="star" size={12} color={palette.warning} />
              <Text style={[styles.qualityText, { color: palette.qualityText }]}>
                {tab.qualityRating.toFixed(1)} / 5 Quality
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={styles.attributionRow}>
        <Text style={[styles.authorText, { color: palette.textSecondary }]}>
          By {tab.author}
        </Text>

        {tab.sourceUrl && /^https?:\/\//i.test(tab.sourceUrl) ? (
          <Pressable
            onPress={() => Linking.openURL(tab.sourceUrl).catch(() => undefined)}
            style={styles.sourceLink}
          >
            <Text style={[styles.sourceLinkText, { color: palette.accent }]}>
              {tab.source}
            </Text>
            <Ionicons name="open-outline" size={12} color={palette.accent} />
          </Pressable>
        ) : (
          <Text style={[styles.authorText, { color: palette.textMuted }]}>
            {tab.source}
          </Text>
        )}
      </View>

      <View style={styles.quickActionRow}>
        <Pressable
          onPress={() => setMasteryOpen(true)}
          style={[
            styles.quickPill,
            {
              borderColor: masteryMeta ? masteryMeta.color : palette.border,
              backgroundColor: palette.bg,
            },
          ]}
          accessibilityLabel="Open mastery status and setlists"
        >
          <View
            style={[
              styles.masteryDot,
              { backgroundColor: masteryMeta ? masteryMeta.color : palette.textMuted },
            ]}
          />
          <Text
            style={[
              styles.quickPillText,
              { color: masteryMeta ? masteryMeta.color : palette.textSecondary },
            ]}
          >
            {masteryMeta ? masteryMeta.shortLabel : 'Mastery'}
            {inSetlistsCount > 0 ? ` • ${inSetlistsCount} setlist${inSetlistsCount > 1 ? 's' : ''}` : ' & Setlists'}
          </Text>
        </Pressable>

        {!isScore ? (
          <Pressable
            onPress={() => setEditOpen(true)}
            style={[
              styles.quickPill,
              {
                borderColor: hasCustomEdit ? palette.accent : palette.border,
                backgroundColor: hasCustomEdit ? palette.accentSoft : palette.bg,
              },
            ]}
            accessibilityLabel="Edit local ASCII tab copy"
          >
            <Ionicons
              name="create-outline"
              size={13}
              color={hasCustomEdit ? palette.accent : palette.textSecondary}
            />
            <Text
              style={[
                styles.quickPillText,
                { color: hasCustomEdit ? palette.accent : palette.textSecondary },
              ]}
            >
              {hasCustomEdit ? 'Edit Copy' : 'Edit Tab'}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  ) : null;

  // Single ReferenceAudioPanel instance per mount (inside headerSlot on compact/embedded,
  // or inside ReaderStudioPanel's Notes & OST tab on studio/wide full screen).
  const referencePanelCompact =
    tab && !useStudioPanel ? (
      <ReferenceAudioPanel
        ref={refAudioRef}
        tabId={tab.id}
        suggestedSections={suggestedSections}
        onBeforePlay={handleBeforeRefAudioPlay}
        onJumpToSection={handleJumpToSection}
        defaultExpanded={false}
      />
    ) : null;

  const readerHeaderSlot = tab ? (
    <View>
      {headerInfo}
      {referencePanelCompact}
    </View>
  ) : null;

  const notesAndOstSlot =
    tab && useStudioPanel ? (
      <View style={styles.studioNotesWrap}>
        {suggestedSections.length > 0 ? (
          <View
            style={[
              styles.studioCard,
              { backgroundColor: palette.bg, borderColor: palette.border },
            ]}
          >
            <Text style={[styles.studioLabel, { color: palette.textMuted }]}>
              Sections
            </Text>
            <View style={styles.sectionChips}>
              {suggestedSections.map((sec) => (
                <Pressable
                  key={sec}
                  onPress={() => handleJumpToSection(sec)}
                  style={[
                    styles.sectionChip,
                    { backgroundColor: palette.surface, borderColor: palette.border },
                  ]}
                >
                  <Text
                    style={[styles.sectionChipText, { color: palette.textSecondary }]}
                    numberOfLines={1}
                  >
                    {sec}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        <View
          style={[
            styles.studioCard,
            { backgroundColor: palette.bg, borderColor: palette.border },
          ]}
        >
          <View style={styles.noteHeaderRow}>
            <Text style={[styles.studioLabel, { color: palette.textMuted }]}>
              Personal Notes
            </Text>
            <Pressable
              onPress={handleSaveInlineNote}
              style={[
                styles.saveNoteBtn,
                { backgroundColor: palette.accentSoft, borderColor: palette.accent },
              ]}
            >
              <Text style={[styles.saveNoteText, { color: palette.accent }]}>
                {noteSavedFlash ? 'Saved' : 'Save'}
              </Text>
            </Pressable>
          </View>
          <TextInput
            value={inlineNoteDraft}
            onChangeText={setInlineNoteDraft}
            placeholder="Capo tips, fingerings, hard measures…"
            placeholderTextColor={palette.textMuted}
            multiline
            textAlignVertical="top"
            style={[
              styles.inlineNoteInput,
              {
                color: palette.text,
                borderColor: palette.border,
                backgroundColor: palette.surface,
              },
            ]}
          />
        </View>

        <ReferenceAudioPanel
          ref={refAudioRef}
          tabId={tab.id}
          suggestedSections={suggestedSections}
          onBeforePlay={handleBeforeRefAudioPlay}
          onJumpToSection={handleJumpToSection}
          defaultExpanded
        />
      </View>
    ) : null;

  const headerActions = tab ? (
    <View style={styles.headerActionsRow}>
      <Pressable
        onPress={() => setNotesOpen(true)}
        hitSlop={10}
        style={styles.notesIconWrap}
        accessibilityLabel="Open personal practice notes"
        testID="reader-notes-open"
      >
        <Ionicons name="document-text-outline" size={20} color={palette.textSecondary} />
        {hasNotes ? (
          <View style={[styles.notesDot, { backgroundColor: palette.accent }]} />
        ) : null}
      </Pressable>
      <Pressable
        onPress={() => {
          setExportError(null);
          setExportOpen(true);
        }}
        hitSlop={10}
        accessibilityLabel="Export tab or score"
        testID="reader-export-open"
      >
        <Ionicons name="share-outline" size={21} color={palette.textSecondary} />
      </Pressable>
      <Pressable
        onPress={() => toggleFavorite(tab)}
        hitSlop={10}
        accessibilityLabel={favored ? 'Remove from favorites' : 'Save to favorites'}
        testID="reader-favorite-toggle"
      >
        <Ionicons
          name={favored ? 'heart' : 'heart-outline'}
          size={22}
          color={favored ? palette.heart : palette.textSecondary}
        />
      </Pressable>
    </View>
  ) : null;

  return (
    <View style={[styles.container, { backgroundColor: palette.bg }]}>
      {!embedded ? (
        <Stack.Screen
          options={{
            title: tab?.songTitle ?? 'Tab Reader',
            headerStyle: { backgroundColor: palette.headerBg },
            headerTintColor: palette.text,
            headerRight: () => headerActions,
          }}
        />
      ) : (
        <View
          style={[
            styles.embeddedBar,
            { backgroundColor: palette.headerBg, borderBottomColor: palette.border },
          ]}
        >
          <View style={styles.embeddedTitleWrap}>
            <Text style={[styles.embeddedTitle, { color: palette.text }]} numberOfLines={1}>
              {tab?.songTitle ?? 'Loading…'}
            </Text>
            {tab ? (
              <Text style={[styles.embeddedSub, { color: palette.textMuted }]} numberOfLines={1}>
                {tab.game}
              </Text>
            ) : null}
          </View>

          {headerActions}

          {onOpenFullStudio && tab ? (
            <Pressable
              onPress={onOpenFullStudio}
              style={[
                styles.fullStudioBtn,
                { backgroundColor: palette.accent, borderColor: palette.accent },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Open tab in Full Studio"
              testID="open-full-studio-btn"
            >
              <Ionicons name="expand-outline" size={14} color={palette.onAccent} />
              <Text style={[styles.fullStudioText, { color: palette.onAccent }]}>
                Full Studio
              </Text>
            </Pressable>
          ) : null}
        </View>
      )}

      {!tab && isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="small" color={palette.accent} />
          <Text style={[styles.stateText, { color: palette.textMuted }]}>
            Loading tab…
          </Text>
        </View>
      ) : !tab || error ? (
        <View style={styles.center}>
          <Ionicons name="alert-circle-outline" size={30} color={palette.warning} />
          <Text style={[styles.errorTitle, { color: palette.text }]}>
            Could not load this tab
          </Text>
          <Text style={[styles.stateText, { color: palette.textMuted }]}>
            {error instanceof Error ? error.message : 'Tab unavailable offline.'}
          </Text>
        </View>
      ) : waitingForPrefs ? (
        <View style={styles.center}>
          <ActivityIndicator size="small" color={palette.accent} />
        </View>
      ) : isScore ? (
        <GuitarProViewer
          key={tab.id}
          ref={gpRef}
          fileUrl={tab.format === 'tex' ? null : resolveScoreDownloadUrl(tab.id, tab.fileUrl)}
          base64Data={tab.format === 'tex' ? null : localBinary}
          alphaTexData={tab.format === 'tex' ? tab.rawContent : null}
          title={tab.songTitle}
          isDarkMode={isDarkMode}
          initialPrefs={tabPrefs}
          onPrefsChange={handlePrefsChange}
          onPracticeStateChange={handlePracticeStateChange}
          studioMode={useStudioPanel}
          studioPanelWidth={studioPanelWidth}
          headerSlot={readerHeaderSlot}
          notesAndOstSlot={notesAndOstSlot}
        />
      ) : (
        <AsciiTabReader
          key={tab.id}
          ref={asciiRef}
          rawContent={activeAsciiContent}
          title={tab.songTitle}
          tuningHint={tab.tuning}
          headerSlot={readerHeaderSlot}
          initialPrefs={tabPrefs}
          onPrefsChange={handlePrefsChange}
          onPracticeStateChange={handlePracticeStateChange}
          studioMode={useStudioPanel}
          studioPanelWidth={studioPanelWidth}
          notesAndOstSlot={notesAndOstSlot}
        />
      )}

      {tab ? (
        <>
          <ExportSheetModal
            visible={exportOpen}
            onClose={() => setExportOpen(false)}
            title={tab.songTitle}
            exportingFormat={exportingFormat}
            error={exportError}
            onExport={handleExport}
          />
          <TabNotesSheet
            visible={notesOpen}
            onClose={() => setNotesOpen(false)}
            title={tab.songTitle}
            initialNotes={tabPrefs?.notes ?? ''}
            onSave={(notes) => handlePrefsChange({ notes })}
          />
          <MasterySetlistSheet
            visible={masteryOpen}
            onClose={() => setMasteryOpen(false)}
            tab={tab}
          />
          {!isScore ? (
            <AsciiEditModal
              visible={editOpen}
              onClose={() => setEditOpen(false)}
              title={tab.songTitle}
              initialText={activeAsciiContent}
              hasCustomEdit={hasCustomEdit}
              onSave={async (text) => {
                await saveEditedContent(tab.id, text);
                setEditedRawContent(text);
              }}
              onRevert={async () => {
                await revertEdit(tab.id);
                setEditedRawContent(null);
              }}
            />
          ) : null}
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingRight: 6,
  },
  embeddedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  embeddedTitleWrap: {
    flex: 1,
    minWidth: 0,
  },
  embeddedTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  embeddedSub: {
    fontSize: 11,
    fontWeight: '500',
  },
  fullStudioBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  fullStudioText: {
    fontSize: 11,
    fontWeight: '800',
  },
  notesIconWrap: {
    position: 'relative',
  },
  notesDot: {
    position: 'absolute',
    top: -1,
    right: -2,
    width: 7,
    height: 7,
    borderRadius: 999,
  },
  studioNotesWrap: {
    gap: 10,
  },
  studioCard: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 9,
    gap: 7,
  },
  studioLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  sectionChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  sectionChip: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  sectionChipText: {
    fontSize: 11,
    fontWeight: '600',
  },
  noteHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  saveNoteBtn: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  saveNoteText: {
    fontSize: 10.5,
    fontWeight: '800',
  },
  inlineNoteInput: {
    minHeight: 84,
    borderWidth: 1,
    borderRadius: 8,
    padding: 8,
    fontSize: 12,
    lineHeight: 17,
  },
  metaCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 5,
    marginBottom: 10,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  leftBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  consoleBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  consoleText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  editedBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    borderWidth: 1,
  },
  editedText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  tuningText: {
    fontSize: 11,
    fontWeight: '500',
    flexShrink: 1,
  },
  songTitle: {
    fontSize: 19,
    fontWeight: '800',
    marginTop: 2,
  },
  gameTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  ratingsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  ratingPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
  },
  ratingText: {
    fontSize: 11,
    fontWeight: '700',
  },
  qualityPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(251, 191, 36, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(251, 191, 36, 0.3)',
  },
  qualityText: {
    fontSize: 11,
    fontWeight: '700',
  },
  attributionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  authorText: {
    fontSize: 12,
    fontWeight: '500',
  },
  sourceLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  sourceLinkText: {
    fontSize: 12,
    fontWeight: '600',
  },
  quickActionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  quickPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  masteryDot: {
    width: 7,
    height: 7,
    borderRadius: 999,
  },
  quickPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 8,
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  stateText: {
    fontSize: 13,
    textAlign: 'center',
  },
});
