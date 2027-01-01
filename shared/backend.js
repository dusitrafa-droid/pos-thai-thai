// One small interface over Firestore, or over localStorage in test mode.
import CFG from './firebase-config.js';
export const TEST = !CFG || !CFG.apiKey || CFG.apiKey.startsWith('PASTE');
export const TABLES = [[1,2],[2,2],[3,2],[4,2],[5,2]];          // [table, seats]; 4 and 5 can be pushed together
export const WALKIN = 0;                                          // table number 0 = walk-in / take-away queue
export const QDEF = {home:false, open:false, max:10, show:5, n:0, fin:0, last:'', day:'', act:[], ready:[], pre:true, close:'21:00', prep:20};
// a pickup time "HH:MM" as today's timestamp (restaurant day)
export const pickMs = (hm, ref = Date.now()) => { const [h, m] = String(hm).split(':').map(Number), d = new Date(ref); d.setHours(h, m, 0, 0); return d.getTime() };
export const today = () => { const d = new Date(Date.now() - 6*3600e3); return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate() };
export const dayStart = () => { const d = new Date(); d.setHours(0,0,0,0); return d.getTime() - 6*3600e3 };

async function firebase(cfg){
  const B = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const [{initializeApp}, fs, au] = await Promise.all([import(B+'firebase-app.js'), import(B+'firebase-firestore.js'), import(B+'firebase-auth.js')]);
  const app = initializeApp(cfg), db = fs.getFirestore(app), auth = au.getAuth(app);
  const ms = v => v && v.toMillis ? v.toMillis() : Date.now();
  return {
    addOrder: o => fs.addDoc(fs.collection(db,'orders'), {...o, st:'new', at: fs.serverTimestamp()}),
    // Walk-in: take the next queue number and add the order in one transaction; the rules check both together.
    addWalkin: (o, contact) => fs.runTransaction(db, async tx => {
      const qr = fs.doc(db,'queue','now'), q = await tx.get(qr), d = q.exists() ? q.data() : null;
      if (!d || !(o.mode === 'home' ? d.home : d.open)) throw Object.assign(new Error('closed'), {code:'q-closed'});
      if (d.n - d.fin >= d.max) throw Object.assign(new Error('full'), {code:'q-full'});
      const ref = fs.doc(fs.collection(db,'orders')), n = d.n + 1;
      tx.update(qr, {n, last: ref.id});
      tx.set(ref, {...o, t: 0, q: n, st:'new', at: fs.serverTimestamp()});
      if (contact) tx.set(fs.doc(db,'contacts',ref.id), {...contact, at: fs.serverTimestamp()});   // name + phone: only staff can read
      return {id: ref.id, q: n};
    }),
    watchContacts: (since, cb, err) => fs.onSnapshot(fs.query(fs.collection(db,'contacts'), fs.where('at','>=',fs.Timestamp.fromMillis(since))),
      s => { const m = {}; s.docs.forEach(d => m[d.id] = d.data()); cb(m) }, err),
    watchQueue: (cb, err) => fs.onSnapshot(fs.doc(db,'queue','now'), d => cb({...QDEF, ...(d.exists() ? d.data() : {}), exists: d.exists()}), err),
    setQueue: p => fs.setDoc(fs.doc(db,'queue','now'), p, {merge: true}),
    // staff: make the count of places in use match the orders really open (self-healing, exact)
    fixQueue: (f) => fs.runTransaction(db, async tx => { const qr = fs.doc(db,'queue','now'), q = await tx.get(qr); const p = f(q.exists() ? {...QDEF, ...q.data()} : {...QDEF}); if (p) tx.set(qr, p, {merge: true}) }),
    watchMyOrder: (id, cb, err) => fs.onSnapshot(fs.doc(db,'orders',id), d => cb(d.exists() ? d.data() : null), err),
    watchOrders: (since, cb, err) => fs.onSnapshot(
      fs.query(fs.collection(db,'orders'), fs.where('at','>=',fs.Timestamp.fromMillis(since)), fs.orderBy('at')),
      s => cb(s.docs.map(d => ({...d.data(), id:d.id, at:ms(d.data().at)}))), err),
    setOrder: (id, p) => fs.updateDoc(fs.doc(db,'orders',id), p),
    watchTables: (cb, err) => fs.onSnapshot(fs.collection(db,'tables'), s => { const m = {}; s.docs.forEach(d => m[d.id] = d.data()); cb(m) }, err),
    setTable: (t, open) => fs.setDoc(fs.doc(db,'tables',String(t)), {open, since: Date.now()}),
    watchSoldout: (cb, err) => fs.onSnapshot(fs.doc(db,'config','soldout'), d => cb(d.exists() ? d.data().ids || [] : []), err),
    setSoldout: ids => fs.setDoc(fs.doc(db,'config','soldout'), {ids}),
    onAuth: cb => au.onAuthStateChanged(auth, u => cb(u ? {uid:u.uid, email:u.email} : null)),
    signIn: (e, p) => au.signInWithEmailAndPassword(auth, e, p),
    signOut: () => au.signOut(auth),
  };
}

function testMode(){
  const K = {o:'qr_test_orders', t:'qr_test_tables', s:'qr_test_soldout', q:'qr_test_queue', c:'qr_test_contacts'};
  const rd = (k, d) => { try { return JSON.parse(localStorage.getItem(K[k])) ?? d } catch { return d } };
  const L = {o:new Set, t:new Set, s:new Set, q:new Set, c:new Set}, A = new Set;
  const ping = k => L[k].forEach(f => f());
  addEventListener('storage', e => { for (const k in K) if (e.key === K[k]) ping(k) });
  const wr = (k, v) => { localStorage.setItem(K[k], JSON.stringify(v)); ping(k) };
  const sub = (k, f) => { L[k].add(f); setTimeout(f); return () => L[k].delete(f) };
  let user = JSON.parse(sessionStorage.getItem('qr_test_user') || 'null');
  const setU = u => { user = u; u ? sessionStorage.setItem('qr_test_user', JSON.stringify(u)) : sessionStorage.removeItem('qr_test_user'); A.forEach(f => f(u)) };
  return {
    addOrder: async o => {
      if (!(rd('t', {})[o.t] || {}).open) throw Object.assign(new Error('closed'), {code:'permission-denied'});
      wr('o', [...rd('o', []), {...o, st:'new', id:'x'+Date.now().toString(36)+Math.random().toString(36).slice(2,6), at:Date.now()}]);
    },
    addWalkin: async (o, contact) => {
      const d = {...QDEF, ...rd('q', {})};
      if (!(o.mode === 'home' ? d.home : d.open)) throw Object.assign(new Error('closed'), {code:'q-closed'});
      if (d.n - d.fin >= d.max) throw Object.assign(new Error('full'), {code:'q-full'});
      const id = 'w'+Date.now().toString(36)+Math.random().toString(36).slice(2,6), n = d.n + 1;
      wr('q', {...rd('q', {}), n, last:id}); if (contact) wr('c', {...rd('c', {}), [id]: {...contact, at:Date.now()}}); wr('o', [...rd('o', []), {...o, t:0, q:n, st:'new', id, at:Date.now()}]);
      return {id, q:n};
    },
    watchContacts: (since, cb) => sub('c', () => cb(rd('c', {}))),
    watchQueue: cb => sub('q', () => { const v = rd('q', null); cb({...QDEF, ...(v || {}), exists: !!v}) }),
    setQueue: async p => wr('q', {...rd('q', {}), ...p}),
    fixQueue: async f => { const p = f({...QDEF, ...rd('q', {})}); if (p) wr('q', {...rd('q', {}), ...p}) },
    watchMyOrder: (id, cb) => sub('o', () => cb(rd('o', []).find(x => x.id === id) || null)),
    watchOrders: (since, cb) => sub('o', () => cb(rd('o', []).filter(x => x.at >= since))),
    setOrder: async (id, p) => wr('o', rd('o', []).map(x => x.id === id ? {...x, ...p} : x)),
    watchTables: cb => sub('t', () => cb(rd('t', {}))),
    setTable: async (t, open) => { const m = rd('t', {}); m[t] = {open, since:Date.now()}; wr('t', m) },
    watchSoldout: cb => sub('s', () => cb(rd('s', []))),
    setSoldout: async ids => wr('s', ids),
    onAuth: cb => { A.add(cb); setTimeout(() => cb(user)) },
    signIn: async () => setU({uid:'test', email:'test'}),
    signOut: async () => setU(null),
  };
}

export default TEST ? testMode() : await firebase(CFG);
