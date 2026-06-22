import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, Modal, FlatList, TextInput,
  Dimensions, SafeAreaView, StatusBar, Platform,
} from 'react-native';
import { footballAPI, FootballTeam, PredictionResult, GroupRow, Match2026, WCHistory } from '@/services/api';
import { FootballColors as FC } from '@/constants/theme';

const { width } = Dimensions.get('window');
const GROUPS = ['A','B','C','D','E','F','G','H','I','J','K','L'];

type Tab = 'predict' | 'standings' | 'results' | 'history';

// ─── Main Screen ──────────────────────────────────────────────────────────────
export default function FootballScreen() {
  const [activeTab, setActiveTab] = useState<Tab>('predict');

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={FC.pitchDark} />

      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>⚽ FIFA World Cup 2026</Text>
        <Text style={styles.headerSub}>USA · Canada · Mexico</Text>
      </View>

      {/* Tab bar */}
      <View style={styles.tabBar}>
        {([
          { key: 'predict',   label: '🎯 Predict' },
          { key: 'standings', label: '📊 Groups'  },
          { key: 'results',   label: '📋 Results' },
          { key: 'history',   label: '🏆 History' },
        ] as { key: Tab; label: string }[]).map(t => (
          <TouchableOpacity
            key={t.key}
            style={[styles.tabBtn, activeTab === t.key && styles.tabBtnActive]}
            onPress={() => setActiveTab(t.key)}
          >
            <Text style={[styles.tabLabel, activeTab === t.key && styles.tabLabelActive]}>
              {t.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Content */}
      {activeTab === 'predict'   && <PredictTab />}
      {activeTab === 'standings' && <StandingsTab />}
      {activeTab === 'results'   && <ResultsTab />}
      {activeTab === 'history'   && <HistoryTab />}
    </SafeAreaView>
  );
}

// ─── Predict Tab ─────────────────────────────────────────────────────────────
function PredictTab() {
  const [teams, setTeams]           = useState<FootballTeam[]>([]);
  const [homeTeam, setHomeTeam]     = useState<FootballTeam | null>(null);
  const [awayTeam, setAwayTeam]     = useState<FootballTeam | null>(null);
  const [prediction, setPrediction] = useState<PredictionResult | null>(null);
  const [loading, setLoading]       = useState(false);
  const [loadingTeams, setLoadingTeams] = useState(true);
  const [pickerFor, setPickerFor]   = useState<'home' | 'away' | null>(null);
  const [error, setError]           = useState('');

  useEffect(() => {
    footballAPI.getTeams()
      .then(setTeams)
      .catch(() => setError('Failed to load teams'))
      .finally(() => setLoadingTeams(false));
  }, []);

  const predict = useCallback(async () => {
    if (!homeTeam || !awayTeam) return;
    setLoading(true);
    setError('');
    setPrediction(null);
    try {
      const result = await footballAPI.predict(homeTeam.id, awayTeam.id);
      setPrediction(result);
    } catch (e: any) {
      setError(e.message || 'Prediction failed');
    } finally {
      setLoading(false);
    }
  }, [homeTeam, awayTeam]);

  if (loadingTeams) {
    return <View style={styles.center}><ActivityIndicator color={FC.gold} size="large" /></View>;
  }

  return (
    <ScrollView style={styles.scrollArea} contentContainerStyle={{ paddingBottom: 40 }}>
      {/* Team pickers */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Select Teams</Text>
        <View style={styles.pickerRow}>
          <TeamPicker
            label="Home Team"
            team={homeTeam}
            onPress={() => setPickerFor('home')}
          />
          <View style={styles.vsBox}>
            <Text style={styles.vsText}>VS</Text>
          </View>
          <TeamPicker
            label="Away Team"
            team={awayTeam}
            onPress={() => setPickerFor('away')}
          />
        </View>
      </View>

      {/* Predict button */}
      <TouchableOpacity
        style={[styles.predictBtn, (!homeTeam || !awayTeam || loading) && styles.predictBtnDisabled]}
        onPress={predict}
        disabled={!homeTeam || !awayTeam || loading}
      >
        {loading
          ? <ActivityIndicator color="#000" />
          : <Text style={styles.predictBtnText}>⚡ Predict Match</Text>
        }
      </TouchableOpacity>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      {/* Prediction result */}
      {prediction && <PredictionCard result={prediction} />}

      {/* Team picker modal */}
      <TeamPickerModal
        visible={pickerFor !== null}
        teams={teams}
        exclude={pickerFor === 'home' ? awayTeam?.id : homeTeam?.id}
        onSelect={t => {
          if (pickerFor === 'home') { setHomeTeam(t); setPrediction(null); }
          else                      { setAwayTeam(t); setPrediction(null); }
          setPickerFor(null);
        }}
        onClose={() => setPickerFor(null)}
      />
    </ScrollView>
  );
}

// Team picker button
function TeamPicker({ label, team, onPress }: { label: string; team: FootballTeam | null; onPress: () => void }) {
  return (
    <TouchableOpacity style={styles.teamPickerBtn} onPress={onPress}>
      <Text style={styles.teamPickerLabel}>{label}</Text>
      {team ? (
        <>
          <Text style={styles.teamPickerFlag}>{team.flag}</Text>
          <Text style={styles.teamPickerName}>{team.name}</Text>
          <Text style={styles.teamPickerElo}>ELO {team.eloRating}</Text>
        </>
      ) : (
        <Text style={styles.teamPickerPlaceholder}>Tap to select</Text>
      )}
    </TouchableOpacity>
  );
}

// Scrollable team list modal
function TeamPickerModal({
  visible, teams, exclude, onSelect, onClose,
}: { visible: boolean; teams: FootballTeam[]; exclude?: string; onSelect: (t: FootballTeam) => void; onClose: () => void }) {
  const [query, setQuery] = useState('');

  const filtered = teams.filter(t =>
    t.id !== exclude &&
    (query === '' || t.name.toLowerCase().includes(query.toLowerCase()) || t.id.toLowerCase().includes(query.toLowerCase()))
  );

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View style={styles.modalBox}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Select Team</Text>
            <TouchableOpacity onPress={onClose}><Text style={styles.modalClose}>✕</Text></TouchableOpacity>
          </View>
          <TextInput
            style={styles.searchInput}
            placeholder="Search teams..."
            placeholderTextColor={FC.textSecond}
            value={query}
            onChangeText={setQuery}
          />
          <FlatList
            data={filtered}
            keyExtractor={t => t.id}
            renderItem={({ item: t }) => (
              <TouchableOpacity style={styles.modalTeamRow} onPress={() => { onSelect(t); setQuery(''); }}>
                <Text style={styles.modalTeamFlag}>{t.flag}</Text>
                <View style={styles.modalTeamInfo}>
                  <Text style={styles.modalTeamName}>{t.name}</Text>
                  <Text style={styles.modalTeamMeta}>Group {t.group2026}  ·  #{t.fifaRanking} FIFA  ·  ELO {t.eloRating}</Text>
                </View>
              </TouchableOpacity>
            )}
            ItemSeparatorComponent={() => <View style={styles.divider} />}
          />
        </View>
      </View>
    </Modal>
  );
}

// Prediction result card
function PredictionCard({ result }: { result: PredictionResult }) {
  const { homeTeam: h, awayTeam: a, prediction: p } = result;
  const total = p.probabilities.homeWin + p.probabilities.draw + p.probabilities.awayWin;

  return (
    <View style={styles.predCard}>
      <Text style={styles.predTitle}>Match Prediction</Text>

      {/* Teams header */}
      <View style={styles.predTeamsRow}>
        <View style={styles.predTeamCol}>
          <Text style={styles.predFlag}>{h.flag}</Text>
          <Text style={styles.predTeamName}>{h.name}</Text>
          <Text style={styles.predElo}>ELO {h.eloRating}</Text>
        </View>
        <View style={styles.predScoreBox}>
          <Text style={styles.predScore}>
            {p.mostLikelyScore.homeGoals} – {p.mostLikelyScore.awayGoals}
          </Text>
          <Text style={styles.predScoreLabel}>Most likely</Text>
        </View>
        <View style={[styles.predTeamCol, { alignItems: 'flex-end' }]}>
          <Text style={styles.predFlag}>{a.flag}</Text>
          <Text style={styles.predTeamName}>{a.name}</Text>
          <Text style={styles.predElo}>ELO {a.eloRating}</Text>
        </View>
      </View>

      {/* Verdict badge */}
      <View style={styles.verdictBadge}>
        <Text style={styles.verdictText}>🏆 {p.verdict}</Text>
      </View>

      {/* Probability bars */}
      <View style={styles.probSection}>
        <ProbBar label={`${h.name} Win`}  value={p.probabilities.homeWin} color={FC.barHome}  total={total} />
        <ProbBar label="Draw"              value={p.probabilities.draw}    color={FC.barDraw}  total={total} />
        <ProbBar label={`${a.name} Win`}  value={p.probabilities.awayWin} color={FC.barAway}  total={total} />
      </View>

      {/* Expected goals */}
      <View style={styles.xgRow}>
        <View style={styles.xgBox}>
          <Text style={styles.xgValue}>{p.expectedGoals.home}</Text>
          <Text style={styles.xgLabel}>xG {h.name}</Text>
        </View>
        <View style={styles.xgDivider} />
        <View style={styles.xgBox}>
          <Text style={styles.xgValue}>{p.expectedGoals.away}</Text>
          <Text style={styles.xgLabel}>xG {a.name}</Text>
        </View>
      </View>

      {/* Top scorelines */}
      <Text style={styles.scorelineTitle}>Top Scorelines</Text>
      <View style={styles.scorelineGrid}>
        {p.topScorelines.map(s => (
          <View key={s.score} style={styles.scorelineItem}>
            <Text style={styles.scorelineScore}>{s.score}</Text>
            <Text style={styles.scorelineProb}>{s.probability}%</Text>
          </View>
        ))}
      </View>

      {/* 2026 form */}
      <View style={styles.formRow}>
        <FormCard team={h} />
        <FormCard team={a} />
      </View>
    </View>
  );
}

function ProbBar({ label, value, color, total }: { label: string; value: number; color: string; total: number }) {
  const pct = Math.round((value / total) * 100);
  return (
    <View style={styles.probBarRow}>
      <Text style={styles.probBarLabel}>{label}</Text>
      <View style={styles.probBarTrack}>
        <View style={[styles.probBarFill, { width: `${pct}%`, backgroundColor: color }]} />
      </View>
      <Text style={styles.probBarValue}>{value}%</Text>
    </View>
  );
}

function FormCard({ team }: { team: PredictionResult['homeTeam'] }) {
  const f = team.form2026;
  return (
    <View style={styles.formCard}>
      <Text style={styles.formFlag}>{team.flag}</Text>
      <Text style={styles.formTeam}>{team.name}</Text>
      {f.played > 0 ? (
        <>
          <Text style={styles.formStat}>{f.played} GP  ·  {f.points} pts</Text>
          <Text style={styles.formStat}>GF {f.goalsFor}  GA {f.goalsAgainst}</Text>
        </>
      ) : (
        <Text style={styles.formStat}>No 2026 data</Text>
      )}
    </View>
  );
}

// ─── Standings Tab ────────────────────────────────────────────────────────────
function StandingsTab() {
  const [standings, setStandings] = useState<Record<string, GroupRow[]> | null>(null);
  const [loading, setLoading]     = useState(true);
  const [selectedGroup, setGroup] = useState('A');

  useEffect(() => {
    footballAPI.getStandings()
      .then(setStandings)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <View style={styles.center}><ActivityIndicator color={FC.gold} size="large" /></View>;

  const rows = standings?.[selectedGroup] ?? [];

  return (
    <ScrollView style={styles.scrollArea} contentContainerStyle={{ paddingBottom: 40 }}>
      {/* Group selector */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.groupSelector}>
        {GROUPS.map(g => (
          <TouchableOpacity
            key={g}
            style={[styles.groupBtn, selectedGroup === g && styles.groupBtnActive]}
            onPress={() => setGroup(g)}
          >
            <Text style={[styles.groupBtnText, selectedGroup === g && styles.groupBtnTextActive]}>
              Group {g}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Table */}
      <View style={styles.tableCard}>
        <Text style={styles.tableTitle}>Group {selectedGroup} Standings</Text>
        {/* Header row */}
        <View style={styles.tableHeader}>
          <Text style={[styles.thCell, { flex: 3 }]}>Team</Text>
          <Text style={styles.thCell}>P</Text>
          <Text style={styles.thCell}>W</Text>
          <Text style={styles.thCell}>D</Text>
          <Text style={styles.thCell}>L</Text>
          <Text style={styles.thCell}>GF</Text>
          <Text style={styles.thCell}>GA</Text>
          <Text style={styles.thCell}>GD</Text>
          <Text style={[styles.thCell, { color: FC.gold }]}>Pts</Text>
        </View>
        {rows.map((row, i) => (
          <View key={row.team.id} style={[styles.tableRow, i % 2 === 0 && styles.tableRowAlt]}>
            <View style={[styles.tdCell, { flex: 3, flexDirection: 'row', alignItems: 'center' }]}>
              <Text style={styles.qualPos}>{i + 1}</Text>
              <Text style={styles.rowFlag}>{row.team.flag}</Text>
              <Text style={styles.rowName} numberOfLines={1}>{row.team.name}</Text>
            </View>
            <Text style={styles.tdCell}>{row.played}</Text>
            <Text style={styles.tdCell}>{row.wins}</Text>
            <Text style={styles.tdCell}>{row.draws}</Text>
            <Text style={styles.tdCell}>{row.losses}</Text>
            <Text style={styles.tdCell}>{row.goalsFor}</Text>
            <Text style={styles.tdCell}>{row.goalsAgainst}</Text>
            <Text style={[styles.tdCell, { color: row.goalDiff > 0 ? FC.win : row.goalDiff < 0 ? FC.loss : FC.textSecond }]}>
              {row.goalDiff > 0 ? '+' : ''}{row.goalDiff}
            </Text>
            <Text style={[styles.tdCell, styles.ptsCell]}>{row.points}</Text>
          </View>
        ))}
        <Text style={styles.tableNote}>Top 2 + best 8 third-place teams advance</Text>
      </View>
    </ScrollView>
  );
}

// ─── Results Tab ──────────────────────────────────────────────────────────────
function ResultsTab() {
  const [matches, setMatches] = useState<Match2026[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterGroup, setFilterGroup] = useState('All');

  useEffect(() => {
    footballAPI.getRecentMatches(50)
      .then(setMatches)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <View style={styles.center}><ActivityIndicator color={FC.gold} size="large" /></View>;

  const filtered = filterGroup === 'All' ? matches : matches.filter(m => m.group === filterGroup);

  return (
    <ScrollView style={styles.scrollArea} contentContainerStyle={{ paddingBottom: 40 }}>
      {/* Filter */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.groupSelector}>
        {['All', ...GROUPS].map(g => (
          <TouchableOpacity
            key={g}
            style={[styles.groupBtn, filterGroup === g && styles.groupBtnActive]}
            onPress={() => setFilterGroup(g)}
          >
            <Text style={[styles.groupBtnText, filterGroup === g && styles.groupBtnTextActive]}>
              {g === 'All' ? 'All' : `Grp ${g}`}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <Text style={styles.sectionTitle} >{filtered.length} match{filtered.length !== 1 ? 'es' : ''} played</Text>

      {filtered.map(m => (
        <View key={m.id} style={styles.resultCard}>
          <View style={styles.resultHeader}>
            <Text style={styles.resultGroup}>Group {m.group}</Text>
            <Text style={styles.resultDate}>{formatDate(m.date)}</Text>
          </View>
          <View style={styles.resultBody}>
            <View style={styles.resultTeam}>
              <Text style={styles.resultFlag}>{m.homeTeamFlag}</Text>
              <Text style={styles.resultTeamName} numberOfLines={1}>{m.homeTeamName}</Text>
            </View>
            <View style={styles.resultScoreBox}>
              <Text style={styles.resultScore}>{m.homeGoals} – {m.awayGoals}</Text>
            </View>
            <View style={[styles.resultTeam, { alignItems: 'flex-end' }]}>
              <Text style={styles.resultFlag}>{m.awayTeamFlag}</Text>
              <Text style={styles.resultTeamName} numberOfLines={1}>{m.awayTeamName}</Text>
            </View>
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

// ─── History Tab ──────────────────────────────────────────────────────────────
function HistoryTab() {
  const [history, setHistory] = useState<WCHistory[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    footballAPI.getHistory()
      .then(data => setHistory([...data].reverse()))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <View style={styles.center}><ActivityIndicator color={FC.gold} size="large" /></View>;

  return (
    <ScrollView style={styles.scrollArea} contentContainerStyle={{ paddingBottom: 40 }}>
      <Text style={styles.sectionTitle}>World Cup Winners (1994–2022)</Text>
      {history.map(wc => (
        <View key={wc.year} style={styles.histCard}>
          <View style={styles.histYear}>
            <Text style={styles.histYearText}>{wc.year}</Text>
            <Text style={styles.histHost}>{wc.host}</Text>
          </View>
          <View style={styles.histContent}>
            <View style={styles.histPodium}>
              <View style={styles.histPodiumItem}>
                <Text style={styles.histMedal}>🥇</Text>
                <Text style={styles.histTeamFlag}>{wc.winner?.flag}</Text>
                <Text style={styles.histTeamName}>{wc.winner?.name}</Text>
              </View>
              <View style={styles.histPodiumItem}>
                <Text style={styles.histMedal}>🥈</Text>
                <Text style={styles.histTeamFlag}>{wc.runnerUp?.flag}</Text>
                <Text style={styles.histTeamName}>{wc.runnerUp?.name}</Text>
              </View>
              <View style={styles.histPodiumItem}>
                <Text style={styles.histMedal}>🥉</Text>
                <Text style={styles.histTeamFlag}>{wc.third?.flag}</Text>
                <Text style={styles.histTeamName}>{wc.third?.name}</Text>
              </View>
            </View>
            {wc.final && (
              <Text style={styles.histFinal}>
                Final: {wc.final.homeGoals}–{wc.final.awayGoals}
                {wc.final.pens ? ' (pens)' : ''}
              </Text>
            )}
            <Text style={styles.histScorer}>
              🎯 Top scorer: {wc.topScorer} ({wc.topScorerGoals} goals)
            </Text>
            <Text style={styles.histGoals}>⚽ {wc.totalGoals} total goals</Text>
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function formatDate(dateStr: string) {
  const d = new Date(dateStr);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  container:         { flex: 1, backgroundColor: FC.navy },
  header:            { backgroundColor: FC.pitchDark, paddingTop: Platform.OS === 'android' ? 20 : 4, paddingBottom: 14, paddingHorizontal: 20, alignItems: 'center' },
  headerTitle:       { fontSize: 22, fontWeight: '700', color: FC.gold, letterSpacing: 0.5 },
  headerSub:         { fontSize: 13, color: FC.textSecond, marginTop: 2 },

  tabBar:            { flexDirection: 'row', backgroundColor: FC.navyLight, borderBottomWidth: 1, borderBottomColor: '#1e3a5f' },
  tabBtn:            { flex: 1, paddingVertical: 12, alignItems: 'center' },
  tabBtnActive:      { borderBottomWidth: 3, borderBottomColor: FC.gold },
  tabLabel:          { fontSize: 11, fontWeight: '600', color: FC.textSecond },
  tabLabelActive:    { color: FC.gold },

  scrollArea:        { flex: 1 },
  center:            { flex: 1, justifyContent: 'center', alignItems: 'center' },

  section:           { margin: 16 },
  sectionTitle:      { fontSize: 16, fontWeight: '700', color: '#fff', marginHorizontal: 16, marginTop: 16, marginBottom: 10 },

  // Predict tab
  pickerRow:         { flexDirection: 'row', alignItems: 'stretch', gap: 8 },
  teamPickerBtn:     { flex: 1, backgroundColor: FC.cardBg, borderRadius: 12, padding: 14, alignItems: 'center', minHeight: 110, justifyContent: 'center', borderWidth: 1, borderColor: '#1e3a5f' },
  teamPickerLabel:   { fontSize: 11, fontWeight: '600', color: FC.gold, marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.5 },
  teamPickerFlag:    { fontSize: 32, marginBottom: 4 },
  teamPickerName:    { fontSize: 13, fontWeight: '700', color: '#fff', textAlign: 'center' },
  teamPickerElo:     { fontSize: 11, color: FC.textSecond, marginTop: 2 },
  teamPickerPlaceholder: { fontSize: 13, color: FC.textSecond, textAlign: 'center' },
  vsBox:             { justifyContent: 'center', alignItems: 'center', width: 36 },
  vsText:            { fontSize: 16, fontWeight: '900', color: FC.gold },

  predictBtn:        { marginHorizontal: 16, marginTop: 4, backgroundColor: FC.gold, borderRadius: 12, paddingVertical: 16, alignItems: 'center' },
  predictBtnDisabled:{ opacity: 0.4 },
  predictBtnText:    { fontSize: 16, fontWeight: '800', color: '#000', letterSpacing: 0.5 },

  errorText:         { color: FC.loss, textAlign: 'center', margin: 12, fontSize: 13 },

  // Prediction card
  predCard:          { margin: 16, backgroundColor: FC.cardBg, borderRadius: 16, padding: 18, borderWidth: 1, borderColor: '#1e3a5f' },
  predTitle:         { fontSize: 15, fontWeight: '700', color: FC.gold, textAlign: 'center', marginBottom: 16 },
  predTeamsRow:      { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 14 },
  predTeamCol:       { flex: 2, alignItems: 'flex-start' },
  predFlag:          { fontSize: 36, marginBottom: 4 },
  predTeamName:      { fontSize: 14, fontWeight: '700', color: '#fff' },
  predElo:           { fontSize: 11, color: FC.textSecond, marginTop: 2 },
  predScoreBox:      { flex: 1.5, alignItems: 'center', justifyContent: 'center' },
  predScore:         { fontSize: 28, fontWeight: '900', color: FC.gold },
  predScoreLabel:    { fontSize: 10, color: FC.textSecond, marginTop: 2 },

  verdictBadge:      { backgroundColor: FC.pitchGreen, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 8, alignSelf: 'center', marginBottom: 14 },
  verdictText:       { fontSize: 14, fontWeight: '700', color: '#fff' },

  probSection:       { marginBottom: 14 },
  probBarRow:        { flexDirection: 'row', alignItems: 'center', marginVertical: 4 },
  probBarLabel:      { width: 110, fontSize: 12, color: FC.textSecond },
  probBarTrack:      { flex: 1, height: 8, backgroundColor: '#1e3a5f', borderRadius: 4, overflow: 'hidden', marginHorizontal: 8 },
  probBarFill:       { height: '100%', borderRadius: 4 },
  probBarValue:      { width: 42, fontSize: 12, fontWeight: '700', color: '#fff', textAlign: 'right' },

  xgRow:             { flexDirection: 'row', backgroundColor: '#112240', borderRadius: 10, marginBottom: 14, overflow: 'hidden' },
  xgBox:             { flex: 1, alignItems: 'center', paddingVertical: 12 },
  xgDivider:         { width: 1, backgroundColor: '#1e3a5f' },
  xgValue:           { fontSize: 22, fontWeight: '800', color: '#fff' },
  xgLabel:           { fontSize: 11, color: FC.textSecond, marginTop: 2 },

  scorelineTitle:    { fontSize: 13, fontWeight: '600', color: FC.textSecond, marginBottom: 8 },
  scorelineGrid:     { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  scorelineItem:     { backgroundColor: '#112240', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, alignItems: 'center', minWidth: 72 },
  scorelineScore:    { fontSize: 15, fontWeight: '700', color: '#fff' },
  scorelineProb:     { fontSize: 11, color: FC.gold, marginTop: 2 },

  formRow:           { flexDirection: 'row', gap: 8 },
  formCard:          { flex: 1, backgroundColor: '#112240', borderRadius: 10, padding: 10, alignItems: 'center' },
  formFlag:          { fontSize: 22, marginBottom: 4 },
  formTeam:          { fontSize: 12, fontWeight: '700', color: '#fff', marginBottom: 4, textAlign: 'center' },
  formStat:          { fontSize: 11, color: FC.textSecond, textAlign: 'center' },

  // Modal
  modalOverlay:      { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  modalBox:          { backgroundColor: FC.navyLight, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '80%', paddingBottom: 20 },
  modalHeader:       { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 18 },
  modalTitle:        { fontSize: 18, fontWeight: '700', color: '#fff' },
  modalClose:        { fontSize: 20, color: FC.textSecond, padding: 4 },
  searchInput:       { margin: 16, marginTop: 0, backgroundColor: FC.cardBg, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10, color: '#fff', fontSize: 15, borderWidth: 1, borderColor: '#1e3a5f' },
  modalTeamRow:      { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  modalTeamFlag:     { fontSize: 28, marginRight: 12 },
  modalTeamInfo:     { flex: 1 },
  modalTeamName:     { fontSize: 15, fontWeight: '700', color: '#fff' },
  modalTeamMeta:     { fontSize: 11, color: FC.textSecond, marginTop: 2 },
  divider:           { height: 1, backgroundColor: '#1e3a5f', marginHorizontal: 16 },

  // Standings
  groupSelector:     { paddingHorizontal: 12, paddingVertical: 12 },
  groupBtn:          { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20, backgroundColor: FC.cardBg, marginHorizontal: 4, borderWidth: 1, borderColor: '#1e3a5f' },
  groupBtnActive:    { backgroundColor: FC.gold, borderColor: FC.gold },
  groupBtnText:      { fontSize: 12, fontWeight: '600', color: FC.textSecond },
  groupBtnTextActive:{ color: '#000' },

  tableCard:         { margin: 16, backgroundColor: FC.cardBg, borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: '#1e3a5f' },
  tableTitle:        { fontSize: 15, fontWeight: '700', color: '#fff', padding: 14, borderBottomWidth: 1, borderBottomColor: '#1e3a5f' },
  tableHeader:       { flexDirection: 'row', backgroundColor: '#112240', paddingHorizontal: 10, paddingVertical: 8 },
  tableRow:          { flexDirection: 'row', paddingHorizontal: 10, paddingVertical: 10 },
  tableRowAlt:       { backgroundColor: '#0f1e38' },
  thCell:            { flex: 1, fontSize: 11, fontWeight: '700', color: FC.textSecond, textAlign: 'center' },
  tdCell:            { flex: 1, fontSize: 12, color: '#fff', textAlign: 'center' },
  qualPos:           { fontSize: 12, fontWeight: '700', color: FC.textSecond, width: 16, marginRight: 4 },
  rowFlag:           { fontSize: 16, marginRight: 4 },
  rowName:           { fontSize: 12, fontWeight: '600', color: '#fff', flex: 1 },
  ptsCell:           { fontWeight: '800', color: FC.gold },
  tableNote:         { fontSize: 11, color: FC.textSecond, textAlign: 'center', padding: 10, borderTopWidth: 1, borderTopColor: '#1e3a5f' },

  // Results
  resultCard:        { marginHorizontal: 16, marginBottom: 8, backgroundColor: FC.cardBg, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: '#1e3a5f' },
  resultHeader:      { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: '#112240', paddingHorizontal: 12, paddingVertical: 6 },
  resultGroup:       { fontSize: 11, fontWeight: '700', color: FC.gold },
  resultDate:        { fontSize: 11, color: FC.textSecond },
  resultBody:        { flexDirection: 'row', alignItems: 'center', padding: 12 },
  resultTeam:        { flex: 2, alignItems: 'flex-start' },
  resultFlag:        { fontSize: 26 },
  resultTeamName:    { fontSize: 12, fontWeight: '600', color: '#fff', marginTop: 2 },
  resultScoreBox:    { flex: 1.5, alignItems: 'center' },
  resultScore:       { fontSize: 22, fontWeight: '900', color: '#fff' },

  // History
  histCard:          { marginHorizontal: 16, marginBottom: 12, backgroundColor: FC.cardBg, borderRadius: 14, overflow: 'hidden', flexDirection: 'row', borderWidth: 1, borderColor: '#1e3a5f' },
  histYear:          { backgroundColor: FC.pitchDark, width: 64, alignItems: 'center', justifyContent: 'center', padding: 10 },
  histYearText:      { fontSize: 18, fontWeight: '900', color: FC.gold },
  histHost:          { fontSize: 10, color: FC.textSecond, textAlign: 'center', marginTop: 2 },
  histContent:       { flex: 1, padding: 12 },
  histPodium:        { flexDirection: 'row', marginBottom: 8 },
  histPodiumItem:    { flex: 1, alignItems: 'center' },
  histMedal:         { fontSize: 14 },
  histTeamFlag:      { fontSize: 20, marginVertical: 2 },
  histTeamName:      { fontSize: 10, color: '#fff', fontWeight: '600', textAlign: 'center' },
  histFinal:         { fontSize: 11, color: FC.textSecond, marginBottom: 3 },
  histScorer:        { fontSize: 11, color: FC.textSecond, marginBottom: 2 },
  histGoals:         { fontSize: 11, color: FC.textSecond },
});
