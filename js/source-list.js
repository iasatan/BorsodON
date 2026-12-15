// Only these public endpoints can be contacted by the Worker.
export const sourceList = {
  miskolc: { name: 'Miskolci Programajánló', url: 'https://programajanlo.miskolc.hu/public/event/filter', type: 'json', municipality: 'Miskolc', period: 'day' },
  mnsz: { name: 'Miskolci Nemzeti Színház', url: 'https://mnsz.hu/hu/musor', type: 'html', municipality: 'Miskolc' },
  muha: { name: 'MÜHA – Művészetek Háza', url: 'https://muhamiskolc.hu/programok', type: 'html', municipality: 'Miskolc' },
  tisza: { name: 'Programod van! – Tiszaújváros', url: 'https://programodvan.tiszaujvaros.hu/', type: 'html', municipality: 'Tiszaújváros' },
  kolor: { name: 'KolorCity', url: 'https://kolorcity.hu/programok/', type: 'html' },
  matyo: { name: 'Mezőkövesd városi rendezvények', url: 'https://mezokovesd.hu/rendezvenyek', type: 'html', municipality: 'Mezőkövesd' },
  tokaj: { name: 'Tokaj Fesztiválkatlan', url: 'https://fesztivalkatlan.hu/', type: 'html', municipality: 'Tokaj' },
  szerencs: { name: 'Szerencs városi eseménynaptár', url: 'https://szerencs.hu/wp-json/tribe/events/v1/events', type: 'json', municipality: 'Szerencs', period: 'month' },
  ozd: { name: 'Ózd – Program ajánlatok', url: 'https://www.ozd.hu/category/program-ajanlatok/feed/', type: 'xml', municipality: 'Ózd' },
  bukk: { name: 'Bükki Nemzeti Park', url: 'https://www.bnpi.hu/hu/esemenynaptar', type: 'html' },
  aggtelek: { name: 'Aggteleki Nemzeti Park – koncert', url: 'https://anp.hu/tura/516', type: 'html', municipality: 'Aggtelek', month: 12 },
  zemplen: { name: 'Tourinform Zemplén – fesztiválműsor', url: 'https://zempleninfo.eu/?ajde_events=zempleni-fesztival', type: 'html', month: 8 },
  county: { name: 'Programturizmus – vármegyei ajánló', url: 'https://www.programturizmus.hu/megye-borsod-abauj-zemplen.html', type: 'html' }
};

export const maxCityPage = 6;
