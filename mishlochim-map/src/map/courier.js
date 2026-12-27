/* דמות השליח, כלי הרכב, הלקוח והדלת. משמש גם את המפה וגם את התצוגה בחנות. קדימה = z-, למעלה = y+, מטרים. */
import * as T from 'three';

export function createCourier() {
  const mat = (color, o = {}) => new T.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.05, ...o });
  const cyan = () => mat(0x00C2E8, { roughness: 0.45, emissive: 0x00C2E8, emissiveIntensity: 0.3 }), M = { helm: cyan(), helmD: mat(0x0090B0), bag: cyan(), bagD: mat(0x0090B0), deck: cyan(), frame: mat(0xf6f8fa), paper: mat(0xc79a63), stone: mat(0xe9dfcf), wood: mat(0x0f6f7d), night: mat(0x2a2420), shirt: mat(0xf2a33a), hair: mat(0x3a2a20), dark: mat(0x1b2129), grey: mat(0x78828d, { metalness: 0.5, roughness: 0.35 }), white: mat(0xf6f8fa), skin: mat(0xc98f68), cloth: mat(0x26303b), jeans: mat(0x3a5276), body: mat(0xf2f4f6, { roughness: 0.3 }), red: mat(0xff3344, { emissive: 0xff2030, emissiveIntensity: 0.9 }), lamp: mat(0xfff6d8, { emissive: 0xffeeb0, emissiveIntensity: 1 }) };
  const add = (p, geo, m, x = 0, y = 0, z = 0) => { const o = new T.Mesh(geo, m); o.position.set(x, y, z); p.add(o); return o; };
  const box = (w, h, d) => new T.BoxGeometry(w, h, d);
  const V = (x, y, z) => new T.Vector3(x, y, z), up = V(0, 1, 0);
  const tube = (p, a, b, r, m) => { const d = b.clone().sub(a), o = add(p, new T.CylinderGeometry(r, r, d.length(), 8), m); o.position.copy(a).add(b).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(up, d.normalize()); return o; };
  const joint = (p, a, b, c, r, m) => { tube(p, a, b, r, m); tube(p, b, c, r * 0.9, m); add(p, new T.SphereGeometry(r, 10, 8), m, b.x, b.y, b.z); };

  // קדימה = -z, למעלה = +y
  const wheel = (p, z, R, w, spokes) => {
    const g = new T.Group(); g.position.set(0, R, z); p.add(g);
    add(g, new T.TorusGeometry(R - w, w, 8, 26), M.dark).rotation.y = Math.PI / 2;
    const hub = add(g, new T.CylinderGeometry(R * 0.18, R * 0.18, w * 2.4, 10), M.grey); hub.rotation.z = Math.PI / 2;
    for (let i = 0; i < spokes; i++) add(g, box(0.02, (R - w) * 2, 0.025), M.grey).rotation.x = i * Math.PI / spokes;
    g.userData.R = R; return g;
  };
  function torso(p, hip, neck, handL, handR, mTop = M.cloth) {
    const g = new T.Group(), d = neck.clone().sub(hip); g.position.copy(hip); g.quaternion.setFromUnitVectors(up, d.clone().normalize()); p.add(g);
    const L = d.length(); const c = add(g, new T.CapsuleGeometry(0.17, L * 0.62, 6, 14), mTop, 0, L * 0.5, 0); c.scale.set(1.15, 1, 0.8);
    // תיק המשלוחים
    const bag = new T.Group(); bag.position.set(0, L * 0.6, 0.39); g.add(bag);
    add(bag, box(0.56, 0.58, 0.44), M.bag); add(bag, box(0.58, 0.06, 0.46), M.bagD, 0, 0.29, 0);
    add(bag, box(0.4, 0.09, 0.012), M.white, 0, 0.02, 0.226); add(bag, box(0.012, 0.09, 0.3), M.white, 0.286, 0.02, 0); add(bag, box(0.012, 0.09, 0.3), M.white, -0.286, 0.02, 0);
    add(bag, box(0.2, 0.05, 0.012), M.red, 0, -0.19, 0.226);
    // ראש וקסדה
    const h = add(p, new T.SphereGeometry(0.125, 16, 12), M.skin, neck.x, neck.y + 0.16, neck.z - 0.02);
    const helm = add(p, new T.SphereGeometry(0.165, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), M.helm, h.position.x, h.position.y + 0.02, h.position.z); helm.scale.z = 1.12; helm.rotation.x = 0.08;
    add(p, box(0.24, 0.03, 0.1), M.helmD, 0, h.position.y + 0.03, h.position.z - 0.17);
    for (const [s, hand] of [[-1, handL], [1, handR]]) {
      const sh = neck.clone().add(V(0.2 * s, -0.08, 0.02)), el = sh.clone().lerp(hand, 0.5).add(V(0.07 * s, -0.1, 0.02));
      joint(p, sh, el, hand, 0.052, mTop); add(p, new T.SphereGeometry(0.055, 8, 8), M.dark, hand.x, hand.y, hand.z);
    }
  }
  const builders = {
    bike(g, b) {
      const w = [wheel(g, -0.58, 0.35, 0.035, 4), wheel(g, 0.56, 0.35, 0.035, 4)], bb = V(0, 0.32, 0.08), seat = V(0, 0.82, 0.24), head = V(0, 0.86, -0.38);
      tube(g, V(0, 0.35, 0.56), bb, 0.022, M.frame); tube(g, V(0, 0.35, 0.56), seat, 0.02, M.frame); tube(g, bb, seat, 0.026, M.frame); tube(g, bb, head, 0.04, M.frame); tube(g, V(0, 0.78, 0.2), head, 0.028, M.frame); tube(g, head, V(0, 0.35, -0.58), 0.026, M.dark);
      const bat = add(g, box(0.09, 0.42, 0.11), M.dark, 0, 0.57, -0.17); bat.rotation.x = -0.7;
      tube(g, seat, V(0, 0.93, 0.27), 0.018, M.grey); add(g, box(0.17, 0.06, 0.27), M.dark, 0, 0.95, 0.27);
      tube(g, head, V(0, 1.04, -0.33), 0.02, M.grey); tube(g, V(-0.31, 1.06, -0.3), V(0.31, 1.06, -0.3), 0.017, M.dark);
      add(g, new T.SphereGeometry(0.055, 10, 8), M.lamp, 0, 0.93, -0.47); add(g, box(0.08, 0.05, 0.03), M.red, 0, 0.8, 0.36);
      torso(b, V(0, 1.02, 0.26), V(0, 1.55, 0.02), V(-0.29, 1.08, -0.29), V(0.29, 1.08, -0.29));
      const crank = new T.Group(); crank.position.copy(bb); g.add(crank); // רגליים מדוושות
      const legs = [-1, 1].map(s => ({ s, a: tube(b, V(0, 0, 0), V(0, 0.44, 0), 0.075, M.jeans), b: tube(b, V(0, 0, 0), V(0, 0.44, 0), 0.058, M.jeans), f: add(b, box(0.09, 0.07, 0.23), M.white) }));
      const setTube = (o, a, b) => { const d = b.clone().sub(a); o.position.copy(a).add(b).multiplyScalar(0.5); o.scale.y = d.length() / 0.44; o.quaternion.setFromUnitVectors(up, d.normalize()); };
      const pedal = ph => { for (const l of legs) { const an = ph + (l.s > 0 ? Math.PI : 0), hip = V(0.1 * l.s, 1.0, 0.24), ft = V(0.12 * l.s, 0.36 + Math.sin(an) * 0.16, 0.06 + Math.cos(an) * 0.16), kn = hip.clone().lerp(ft, 0.5).add(V(0.02 * l.s, 0.1, -0.24)); setTube(l.a, hip, kn); setTube(l.b, kn, ft); l.f.position.set(ft.x, ft.y - 0.03, ft.z - 0.05); } };
      pedal(0); return { wheels: w, pedal, lamp: V(0, 0.93, -0.5) };
    },
    scooter(g, b) {
      const w = [wheel(g, -0.55, 0.13, 0.035, 0), wheel(g, 0.5, 0.13, 0.035, 0)];
      add(g, box(0.21, 0.07, 0.86), M.dark, 0, 0.19, 0.04); add(g, box(0.17, 0.012, 0.7), M.deck, 0, 0.231, 0.06);
      tube(g, V(0, 0.18, -0.52), V(0, 1.13, -0.38), 0.03, M.dark); tube(g, V(-0.27, 1.14, -0.37), V(0.27, 1.14, -0.37), 0.018, M.grey); add(g, box(0.1, 0.03, 0.08), M.grey, 0, 1.17, -0.38);
      add(g, new T.SphereGeometry(0.045, 10, 8), M.lamp, 0, 1.06, -0.43); add(g, box(0.1, 0.04, 0.03), M.red, 0, 0.27, 0.48); const fender = add(g, box(0.09, 0.02, 0.22), M.dark, 0, 0.29, 0.46); fender.rotation.x = -0.25;
      torso(b, V(0, 1.04, 0.1), V(0, 1.62, 0.02), V(-0.24, 1.17, -0.35), V(0.24, 1.17, -0.35));
      joint(b, V(-0.09, 1.06, 0.1), V(-0.1, 0.67, -0.02), V(-0.05, 0.3, -0.06), 0.075, M.jeans); joint(b, V(0.09, 1.06, 0.1), V(0.1, 0.66, 0.1), V(0.05, 0.3, 0.28), 0.075, M.jeans);
      add(b, box(0.1, 0.09, 0.26), M.white, -0.05, 0.275, -0.1); add(b, box(0.1, 0.09, 0.26), M.white, 0.05, 0.275, 0.24);
      return { wheels: w, lamp: V(0, 1.06, -0.46) };
    },
    moped(g, b) {
      const w = [wheel(g, -0.68, 0.25, 0.075, 2), wheel(g, 0.6, 0.25, 0.085, 2)];
      add(g, box(0.36, 0.1, 0.62), M.dark, 0, 0.33, -0.06); const rear = add(g, new T.CapsuleGeometry(0.2, 0.52, 6, 14), M.body, 0, 0.56, 0.47); rear.rotation.x = Math.PI / 2; rear.scale.set(1, 1, 1.05);
      const seat = add(g, box(0.32, 0.12, 0.74), M.dark, 0, 0.79, 0.4); seat.rotation.x = -0.04;
      const sh = add(g, box(0.44, 0.62, 0.09), M.body, 0, 0.62, -0.45); sh.rotation.x = 0.26; const f = add(g, box(0.2, 0.07, 0.42), M.body, 0, 0.5, -0.68); f.rotation.x = 0.1;
      tube(g, V(0, 0.85, -0.44), V(0, 0.25, -0.68), 0.045, M.grey); add(g, box(0.28, 0.2, 0.2), M.body, 0, 1.0, -0.44); tube(g, V(-0.34, 1.05, -0.38), V(0.34, 1.05, -0.38), 0.022, M.dark);
      add(g, new T.SphereGeometry(0.085, 12, 10), M.lamp, 0, 1.0, -0.53); add(g, box(0.22, 0.07, 0.04), M.red, 0, 0.67, 0.9); tube(g, V(0.19, 0.25, 0.25), V(0.21, 0.32, 0.86), 0.05, M.grey);
      for (const s of [-1, 1]) { tube(g, V(0.3 * s, 1.05, -0.38), V(0.4 * s, 1.27, -0.4), 0.01, M.dark); add(g, box(0.13, 0.08, 0.02), M.dark, 0.41 * s, 1.3, -0.4); }
      torso(b, V(0, 0.9, 0.24), V(0, 1.48, 0.12), V(-0.31, 1.08, -0.35), V(0.31, 1.08, -0.35));
      for (const s of [-1, 1]) { joint(b, V(0.1 * s, 0.92, 0.2), V(0.17 * s, 0.84, -0.22), V(0.14 * s, 0.44, -0.14), 0.08, M.jeans); add(b, box(0.1, 0.09, 0.27), M.white, 0.14 * s, 0.42, -0.2); }
      return { wheels: w, lamp: V(0, 1.0, -0.58) };
    },
  };
  const models = {}; for (const k of Object.keys(builders)) { const g = new T.Group(), body = new T.Group(); g.add(body); models[k] = { g, body, ...builders[k](g, body) }; }

  /* אדם עומד או הולך. pose(שלב הצעד, עוצמת ההליכה, הושטת יד, התכופפות) */
  function person({ courier }) {
    const g = new T.Group(), top = new T.Group(); g.add(top); const pivot = (p, x, y, z) => { const o = new T.Group(); o.position.set(x, y, z); p.add(o); return o; }, cloth = courier ? M.cloth : M.shirt;
    const legs = [-1, 1].map(s => { const hip = pivot(g, 0.1 * s, 0.92, 0), knee = pivot(hip, 0, -0.44, 0); tube(hip, V(0, 0, 0), V(0, -0.44, 0), 0.08, M.jeans); add(hip, new T.SphereGeometry(0.08, 10, 8), M.jeans); tube(knee, V(0, 0, 0), V(0, -0.42, 0), 0.064, M.jeans); add(knee, new T.SphereGeometry(0.07, 10, 8), M.jeans); add(knee, box(0.1, 0.09, 0.27), M.white, 0, -0.43, -0.05); return { s, hip, knee }; });
    const chest = add(top, new T.CapsuleGeometry(0.17, 0.34, 6, 14), cloth, 0, 1.2, 0); chest.scale.set(1.15, 1, 0.8);
    const arms = [-1, 1].map(s => { const sh = pivot(top, 0.23 * s, 1.42, 0), el = pivot(sh, 0, -0.28, 0); tube(sh, V(0, 0, 0), V(0, -0.28, 0), 0.055, cloth); add(sh, new T.SphereGeometry(0.06, 10, 8), cloth); tube(el, V(0, 0, 0), V(0, -0.25, 0), 0.045, courier ? cloth : M.skin); add(el, new T.SphereGeometry(0.055, 8, 8), courier ? M.dark : M.skin, 0, -0.27, 0); return { s, sh, el }; });
    add(top, new T.SphereGeometry(0.125, 16, 12), M.skin, 0, 1.68, -0.01);
    const cap = add(top, new T.SphereGeometry(courier ? 0.165 : 0.138, 18, 12, 0, Math.PI * 2, 0, Math.PI * (courier ? 0.58 : 0.5)), courier ? M.helm : M.hair, 0, courier ? 1.7 : 1.7, 0.01); if (!courier) cap.rotation.x = 0.35;
    if (courier) { add(top, box(0.24, 0.03, 0.1), M.helmD, 0, 1.71, -0.17); add(top, box(0.5, 0.52, 0.38), M.bag, 0, 1.22, 0.35); add(top, box(0.52, 0.06, 0.4), M.bagD, 0, 1.49, 0.35); add(top, box(0.36, 0.08, 0.012), M.white, 0, 1.24, 0.546); add(top, box(0.18, 0.045, 0.012), M.red, 0, 1.05, 0.546); }
    const pose = (ph, go, reach = 0, bend = 0) => {
      for (const l of legs) { const a = Math.sin(ph + (l.s > 0 ? Math.PI : 0)); l.hip.rotation.x = a * 0.62 * go + bend * 0.7; l.knee.rotation.x = -Math.max(0, -Math.cos(ph + (l.s > 0 ? Math.PI : 0))) * 0.9 * go - bend * 1.3; }
      for (const m of arms) { m.sh.rotation.x = Math.sin(ph + (m.s < 0 ? Math.PI : 0)) * 0.5 * go * (m.s > 0 ? 0.4 : 1) + (m.s > 0 ? reach * 1.25 : 0); m.el.rotation.x = 0.35 + go * 0.25 - (m.s > 0 ? reach * 0.2 : 0); }
      top.rotation.x = -0.06 * go - bend * 0.75; g.position.y = Math.abs(Math.cos(ph)) * 0.04 * go - bend * 0.17; top.position.z = bend * 0.5; top.position.y = bend * 0.2;
    };
    pose(0, 0); return { g, pose, hand: arms[1].el };
  }
  /* שקית נייר עם ידיות */
  function parcel() { const g = new T.Group(); add(g, box(0.28, 0.32, 0.18), M.paper, 0, 0.16, 0); add(g, box(0.16, 0.08, 0.19), M.bag, 0, 0.17, 0); add(g, new T.TorusGeometry(0.06, 0.01, 6, 12, Math.PI), M.paper, 0, 0.32, 0); return g; }
  /* כניסה לבניין. החזית פונה אל z+ */
  function entrance() {
    const g = new T.Group(); for (const s of [-1, 1]) add(g, box(0.26, 2.5, 0.55), M.stone, 0.76 * s, 1.25, 0); add(g, box(1.78, 0.34, 0.55), M.stone, 0, 2.62, 0); add(g, box(2.1, 0.09, 0.95), M.bagD, 0, 2.84, 0.18); add(g, box(1.3, 2.5, 0.06), M.night, 0, 1.25, -0.24); add(g, box(1.78, 0.08, 0.95), M.stone, 0, 0.04, 0.2); add(g, box(1.05, 0.03, 0.55), M.night, 0, 0.1, 0.72);
    const lamp = add(g, new T.SphereGeometry(0.09, 12, 10), M.lamp, 0, 2.36, 0.24), leaf = new T.Group(); leaf.position.set(-0.62, 0.08, 0.05); g.add(leaf); add(leaf, box(1.24, 2.36, 0.07), M.wood, 0.62, 1.18, 0); add(leaf, box(0.8, 0.55, 0.075), M.lamp, 0.62, 1.75, 0); add(leaf, new T.SphereGeometry(0.05, 10, 8), M.grey, 1.12, 1.1, 0.07); add(g, box(0.13, 0.24, 0.05), M.dark, 0.76, 1.3, 0.29); add(g, box(0.06, 0.06, 0.06), M.red, 0.76, 1.36, 0.3);
    return { g, lamp, set: k => { leaf.rotation.y = -k * 1.75; } };
  }
  const STOCK = { frame: 0xf6f8fa, deck: 0x00C2E8, body: 0xf2f4f6 };
  function dress({ helmet, bag, paint }) { // צבעים מהחנות. ריק = מקורי
    const set = (m, d, c) => { m.color.set(c || 0x00C2E8); m.emissive.copy(m.color); m.emissiveIntensity = c ? 0.12 : 0.3; d.color.set(c || 0x0090B0); if (c) d.color.multiplyScalar(0.7); }; set(M.helm, M.helmD, helmet); set(M.bag, M.bagD, bag);
    for (const k in STOCK) M[k].color.set(paint || STOCK[k]); M.deck.emissive.copy(M.deck.color);
  }
  return { M, add, box, mat, V, tube, models, person, parcel, entrance, dress };
}
