// Taustasäie: rakentaa 3D-radan palat, jotta kuva ei nyi ajon aikana.
import { Terrain3 } from './track3d.js';
import { ChunkBuilder } from './chunk3d.js';

let B = null, gen = 0;
onmessage = ({ data: m }) => {
  if (m.init) { gen = m.gen; B = new ChunkBuilder(new Terrain3(m.stageId, m.seed), m.low, m.finishAt); return; }
  if (!B || m.gen !== gen) return;
  try {
    const c = B.buildChunk(m.k);
    postMessage({ gen, c }, [c.ground, c.idx.buffer, c.solid, c.fluid].filter(Boolean));
  } catch (e) { postMessage({ gen, k: m.k, error: String(e && e.stack || e) }); }
};
