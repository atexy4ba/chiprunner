import { useEffect, useState } from 'react';
import {
  StyleSheet, Text, View, TextInput, TouchableOpacity,
  ScrollView, KeyboardAvoidingView, Platform, Alert,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  startHand, act, options, award, potTotal, streetName,
} from './engine';

const KEY = 'poker:session';
const money = (n) => '$' + n;

export default function App() {
  const [sess, setSess] = useState(null);   // {seats, sb, bb, button} or null
  const [hand, setHand] = useState(null);    // engine state or null
  const [name, setName] = useState('');
  const [buy, setBuy] = useState('200');
  const [raiseTo, setRaiseTo] = useState('');
  const [picks, setPicks] = useState([]);    // showdown winner picks per pot

  useEffect(() => {
    AsyncStorage.getItem(KEY).then((raw) =>
      setSess(raw ? JSON.parse(raw) : { seats: [], sb: 5, bb: 10, button: 0 }));
  }, []);
  useEffect(() => { if (sess) AsyncStorage.setItem(KEY, JSON.stringify(sess)); }, [sess]);

  if (!sess) return <View style={styles.app} />;

  // ---- lobby actions ---------------------------------------------------------
  const addSeat = () => {
    const n = name.trim(); const amt = Number(buy) || 0;
    if (!n || amt <= 0) return;
    setSess((s) => ({ ...s, seats: [...s.seats, { name: n, stack: amt, buyIn: amt }] }));
    setName('');
  };
  const topUp = (i) =>
    promptAmount('Rebuy / top-up', (amt) =>
      setSess((s) => ({ ...s, seats: s.seats.map((p, k) =>
        k === i ? { ...p, stack: p.stack + amt, buyIn: p.buyIn + amt } : p) })));
  const removeSeat = (i) =>
    setSess((s) => ({ ...s, seats: s.seats.filter((_, k) => k !== i) }));
  const setBlind = (field, v) =>
    setSess((s) => ({ ...s, [field]: Number(v) || 0 }));

  const deal = () => {
    try {
      const h = startHand(sess.seats, sess.button, sess.sb, sess.bb);
      setPicks(h.pots ? h.pots.map(() => []) : []);
      setHand(h);
    } catch (e) { Alert.alert('Cannot deal', e.message); }
  };

  // write stacks back to seats and rotate the button to next funded seat
  const finishHand = () => {
    const byName = Object.fromEntries(hand.players.map((p) => [p.name, p.stack]));
    setSess((s) => {
      const seats = s.seats.map((p) => ({ ...p, stack: byName[p.name] ?? p.stack }));
      let b = s.button;
      for (let k = 1; k <= seats.length; k++) {
        const j = (s.button + k) % seats.length;
        if (seats[j].stack > 0) { b = j; break; }
      }
      return { ...s, seats, button: b };
    });
    setHand(null);
  };

  // ---- hand actions ----------------------------------------------------------
  const doAct = (type, to) => {
    try {
      const h = act(hand, type, to);
      if (h.pots && !picks.length) setPicks(h.pots.map(() => []));
      setHand({ ...h });
      setRaiseTo('');
    } catch (e) { Alert.alert('Illegal', e.message); }
  };
  const togglePick = (potIdx, nm) =>
    setPicks((ps) => ps.map((w, k) =>
      k !== potIdx ? w : (w.includes(nm) ? w.filter((x) => x !== nm) : [...w, nm])));
  const doAward = () => {
    if (picks.some((w) => w.length === 0)) { Alert.alert('Pick a winner for every pot'); return; }
    try { setHand({ ...award(hand, picks) }); }
    catch (e) { Alert.alert('Cannot award', e.message); }
  };

  // ---------------------------------------------------------------------------
  if (!hand) return <Lobby {...{ sess, name, setName, buy, setBuy, addSeat, topUp, removeSeat, setBlind, deal }} />;

  const showdown = !!hand.pots;
  const o = options(hand);

  return (
    <KeyboardAvoidingView style={styles.app} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar style="light" />
      <View style={styles.hdr}>
        <Text style={styles.h1}>{hand.done ? 'Hand over' : streetName(hand).toUpperCase()}</Text>
        <Text style={styles.pot}>Pot {money(potTotal(hand))}</Text>
      </View>

      <ScrollView style={{ flex: 1 }}>
        {hand.players.map((p, i) => {
          const badges = [];
          if (i === hand.button) badges.push('D');
          if (p.folded) badges.push('fold');
          if (p.allIn) badges.push('ALL-IN');
          const me = i === hand.toAct && !showdown;
          return (
            <View key={i} style={[styles.row, me && styles.rowActive, p.folded && styles.rowFold]}>
              <View style={{ flex: 1 }}>
                <Text style={styles.pname}>{p.name} {badges.map((b) => <Text key={b} style={styles.badge}>{b} </Text>)}</Text>
                <Text style={styles.psub}>stack {money(p.stack)}{p.streetBet ? `  ·  bet ${money(p.streetBet)}` : ''}</Text>
              </View>
              {hand.winners?.[p.name] ? <Text style={styles.win}>+{money(hand.winners[p.name])}</Text> : null}
            </View>
          );
        })}

        {showdown && !hand.done && (
          <View style={styles.panel}>
            <Text style={styles.panelH}>Showdown — tap winner(s) per pot</Text>
            {hand.pots.map((pot, k) => (
              <View key={k} style={{ marginBottom: 10 }}>
                <Text style={styles.psub}>{k === 0 ? 'Main pot' : `Side pot ${k}`} · {money(pot.amount)}</Text>
                <View style={styles.wrap}>
                  {pot.eligible.map((nm) => (
                    <TouchableOpacity key={nm}
                      style={[styles.chip, picks[k]?.includes(nm) && styles.chipOn]}
                      onPress={() => togglePick(k, nm)}>
                      <Text style={[styles.chipTxt, picks[k]?.includes(nm) && styles.chipTxtOn]}>{nm}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            ))}
            <TouchableOpacity style={styles.primary} onPress={doAward}><Text style={styles.primaryTxt}>Award pots</Text></TouchableOpacity>
          </View>
        )}
      </ScrollView>

      {/* action bar */}
      {!showdown && o && (
        <View style={styles.actions}>
          <Text style={styles.turn}>{o.player.name} to act</Text>
          <View style={styles.btnRow}>
            <Btn label="Fold" kind="fold" onPress={() => doAct('fold')} />
            {o.canCheck
              ? <Btn label="Check" onPress={() => doAct('check')} />
              : <Btn label={`Call ${money(o.toCall)}`} onPress={() => doAct('call')} />}
            {o.canRaise && <Btn label="Raise" kind="go" onPress={() => setRaiseTo(String(o.minRaiseTo))} />}
          </View>
          {raiseTo !== '' && o.canRaise && (
            <View style={styles.raiseBox}>
              <TextInput style={styles.raiseInput} keyboardType="numeric" value={raiseTo}
                onChangeText={setRaiseTo} autoFocus />
              <Btn label="Min" small onPress={() => setRaiseTo(String(o.minRaiseTo))} />
              <Btn label="Pot" small onPress={() => setRaiseTo(String(Math.min(o.maxRaiseTo, potTotal(hand) + o.toCall + o.player.streetBet)))} />
              <Btn label="All-in" small onPress={() => setRaiseTo(String(o.maxRaiseTo))} />
              <Btn label="OK" kind="go" small onPress={() => doAct('raise', Number(raiseTo))} />
            </View>
          )}
        </View>
      )}

      {hand.done && (
        <TouchableOpacity style={styles.primary} onPress={finishHand}><Text style={styles.primaryTxt}>Next hand →</Text></TouchableOpacity>
      )}
    </KeyboardAvoidingView>
  );
}

function Lobby({ sess, name, setName, buy, setBuy, addSeat, topUp, removeSeat, setBlind, deal }) {
  return (
    <KeyboardAvoidingView style={styles.app} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar style="light" />
      <Text style={styles.h1}>♠ Dealer</Text>

      <View style={styles.blinds}>
        <Text style={styles.label}>Blinds</Text>
        <TextInput style={styles.smallInput} keyboardType="numeric" value={String(sess.sb)} onChangeText={(v) => setBlind('sb', v)} />
        <Text style={styles.label}>/</Text>
        <TextInput style={styles.smallInput} keyboardType="numeric" value={String(sess.bb)} onChangeText={(v) => setBlind('bb', v)} />
      </View>

      <ScrollView style={{ flex: 1 }}>
        {sess.seats.length === 0 && <Text style={styles.psub}>Add players to start.</Text>}
        {sess.seats.map((p, i) => (
          <View key={i} style={[styles.row, i === sess.button && styles.rowActive]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.pname}>{p.name}{i === sess.button ? '  D' : ''}</Text>
              <Text style={styles.psub}>stack {money(p.stack)} · net {p.stack - p.buyIn >= 0 ? '+' : ''}{money(p.stack - p.buyIn)}</Text>
            </View>
            <Btn label="+ Rebuy" small onPress={() => topUp(i)} />
            <Btn label="✕" small kind="fold" onPress={() => removeSeat(i)} />
          </View>
        ))}
      </ScrollView>

      <View style={styles.addRow}>
        <TextInput style={styles.addInput} placeholder="Name" placeholderTextColor="#789" value={name} onChangeText={setName} />
        <TextInput style={styles.smallInput} keyboardType="numeric" placeholder="buy-in" placeholderTextColor="#789" value={buy} onChangeText={setBuy} />
        <Btn label="Add" onPress={addSeat} />
      </View>
      <TouchableOpacity style={styles.primary} onPress={deal}><Text style={styles.primaryTxt}>Deal hand</Text></TouchableOpacity>
    </KeyboardAvoidingView>
  );
}

function Btn({ label, onPress, kind, small }) {
  const bg = kind === 'fold' ? '#7a2e2e' : kind === 'go' ? '#ffd166' : '#415a77';
  const fg = kind === 'go' ? '#0d1b2a' : '#fff';
  return (
    <TouchableOpacity onPress={onPress}
      style={[styles.btn, small && styles.btnSmall, { backgroundColor: bg }]}>
      <Text style={[styles.btnTxt, small && { fontSize: 13 }, { color: fg }]}>{label}</Text>
    </TouchableOpacity>
  );
}

// ponytail: Alert.prompt is iOS-only; tiny cross-platform amount prompt via state would
// be more code than this is worth. Use prompt on iOS, default $100 elsewhere.
function promptAmount(title, cb) {
  if (Alert.prompt) Alert.prompt(title, 'Amount', (v) => { const n = Number(v); if (n > 0) cb(n); }, 'plain-text', '', 'numeric');
  else Alert.alert(title, 'Add $100?', [{ text: 'Cancel' }, { text: '+$100', onPress: () => cb(100) }]);
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: '#0d1b2a', paddingTop: 52, paddingHorizontal: 14 },
  hdr: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 10 },
  h1: { color: '#fff', fontSize: 26, fontWeight: '800', marginBottom: 8 },
  pot: { color: '#ffd166', fontSize: 18, fontWeight: '700' },
  blinds: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  label: { color: '#9fb', fontSize: 15, marginHorizontal: 6 },
  row: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#1b263b', borderRadius: 12, padding: 12, marginBottom: 8 },
  rowActive: { borderWidth: 2, borderColor: '#ffd166' },
  rowFold: { opacity: 0.45 },
  pname: { color: '#fff', fontSize: 17, fontWeight: '600' },
  psub: { color: '#8aa', fontSize: 13, marginTop: 2 },
  badge: { color: '#ffd166', fontSize: 12, fontWeight: '700' },
  win: { color: '#4caf50', fontSize: 16, fontWeight: '800' },
  actions: { backgroundColor: '#11203a', borderRadius: 14, padding: 12, marginTop: 6 },
  turn: { color: '#ffd166', fontWeight: '700', marginBottom: 8, textAlign: 'center' },
  btnRow: { flexDirection: 'row', justifyContent: 'space-between' },
  btn: { flex: 1, paddingVertical: 14, borderRadius: 10, alignItems: 'center', marginHorizontal: 4 },
  btnSmall: { flex: 0, paddingVertical: 8, paddingHorizontal: 12, marginHorizontal: 3 },
  btnTxt: { color: '#fff', fontWeight: '700', fontSize: 16 },
  raiseBox: { flexDirection: 'row', alignItems: 'center', marginTop: 10 },
  raiseInput: { backgroundColor: '#0d1b2a', color: '#fff', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, width: 78, fontSize: 16, marginRight: 4 },
  addRow: { flexDirection: 'row', alignItems: 'center', marginVertical: 8 },
  addInput: { flex: 1, backgroundColor: '#1b263b', color: '#fff', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, marginRight: 6 },
  smallInput: { backgroundColor: '#1b263b', color: '#fff', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, width: 64, fontSize: 16, textAlign: 'center' },
  primary: { backgroundColor: '#ffd166', borderRadius: 12, padding: 16, alignItems: 'center', marginTop: 8, marginBottom: 16 },
  primaryTxt: { color: '#0d1b2a', fontWeight: '800', fontSize: 17 },
  panel: { backgroundColor: '#11203a', borderRadius: 14, padding: 12, marginTop: 6 },
  panelH: { color: '#fff', fontWeight: '700', marginBottom: 10 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 6 },
  chip: { backgroundColor: '#1b263b', borderRadius: 20, paddingVertical: 8, paddingHorizontal: 16, marginRight: 8, marginBottom: 8 },
  chipOn: { backgroundColor: '#4caf50' },
  chipTxt: { color: '#cde', fontWeight: '600' },
  chipTxtOn: { color: '#fff' },
});
