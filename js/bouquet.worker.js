import { buildBouquetData } from './bouquet-data.js';

self.onmessage = async ({ data }) => {
  try {
    const result = await buildBouquetData(data.count, data.width, data.height, false, data.occlusionStep);
    const buffers = new Set([result.fit.radialEnvelope.buffer]);
    for (const geometry of [result.geometry, result.occlusion]) {
      for (const attribute of Object.values(geometry.attributes)) buffers.add(attribute.array.buffer);
      if (geometry.index) buffers.add(geometry.index.buffer);
    }
    // Transferencia sin copiar decenas de MB entre hilos.
    self.postMessage(result, [...buffers]);
  } catch (error) { self.postMessage({ error: error.message }); }
};
