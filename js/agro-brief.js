/** Samodejni agrometeorološki povzetek (čista funkcija; brez AI, brez vnaprej napisanih primerov). */
const f0 = (v) => Math.round(v);
const f1 = (v) => v.toFixed(1).replace('.', ',');

/**
 * @param {object} x { rain7:{value,enough,sources}, et07:{value,enough}, wb7:{balance,enough}, dry:{current,endedByMissing},
 *   rain24:{mm,enough}|null, fcRain3:{value,have}, fcRain7:{value,have}, soil:{label,value,min,max}|null, events:string[] }
 */
export function agroBrief(x) {
  const out = [];
  const src = x.rain7?.sources?.includes('station') && x.rain7.sources.length === 1 ? 'po meritvah postaje'
    : x.rain7?.sources?.includes('station') ? 'po meritvah postaje (kjer jih ni, reanaliza ERA5)' : 'po reanalizi ERA5';
  if (x.rain7?.enough) {
    let s = `V zadnjih 7 dneh je ${src} padlo ${f0(x.rain7.value)} mm padavin`;
    if (x.et07?.enough) s += `, referenčna evapotranspiracija ET₀ je znašala ${f0(x.et07.value)} mm`;
    if (x.wb7?.enough) s += `, klimatska vodna bilanca (P − ET₀) je ${x.wb7.balance >= 0 ? '+' : '−'}${f0(Math.abs(x.wb7.balance))} mm`;
    out.push(`${s}.`);
  } else out.push('Za zadnjih 7 dni ni dovolj podatkov o padavinah.');
  if (x.dry && x.dry.current >= 3) out.push(`Sušno obdobje (dnevi z manj kot 1 mm padavin) traja že ${x.dry.current} dni.`);
  if (x.soil) {
    out.push(`Modelsko ocenjena vlažnost tal v plasti ${x.soil.label} je ${x.soil.value.toFixed(2).replace('.', ',')} m³/m³ (v zadnjih 14 dneh med ${x.soil.min.toFixed(2).replace('.', ',')} in ${x.soil.max.toFixed(2).replace('.', ',')}); to je modelska ocena za mrežno točko, ne meritev na parceli.`);
  } else out.push('Podatkov o vlažnosti tal ni.');
  if (x.fcRain3?.have >= 3) {
    out.push(x.fcRain3.value < 1 ? 'V naslednjih treh dneh model ne napoveduje pomembnih padavin.' : `V naslednjih treh dneh model napoveduje približno ${f0(x.fcRain3.value)} mm padavin.`);
  }
  for (const e of x.events ?? []) out.push(e);
  return out;
}

export { f1 };
