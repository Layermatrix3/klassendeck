// Public registry: all available games remain accessible without a teacher account.
export const modules = Object.freeze([
  { id: 'woerterflotte', name: 'WörterFlotte', description: 'Fremdwörter lernen und spielerisch den Wortschatz erweitern.', subject: 'Deutsch · Wortschatz', icon: '/shared/assets/woerterflotte.svg', color: 'ocean', href: '/woerterflotte/' },
  { id: 'kommasprung', name: 'KommaSprung', description: 'Kommasetzung trainieren – mit dem richtigen Sprung zur richtigen Zeit.', subject: 'Deutsch · Grammatik', icon: '/shared/assets/kommasprung.svg', color: 'violet', href: '/kommasprung/' },
  { id: 'stilflotte', name: 'StilFlotte', description: 'Sprachliche Mittel erkennen, verstehen und anwenden.', subject: 'Deutsch · Stilmittel', icon: '/shared/assets/stilflotte.svg', color: 'coral', href: null },
  { id: 'matheflotte', name: 'MatheFlotte', description: 'Mathematische Fähigkeiten spielerisch vertiefen.', subject: 'Mathematik', icon: '/shared/assets/matheflotte.svg', color: 'mint', href: null }
].map(Object.freeze));
