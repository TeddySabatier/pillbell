// The designs the app can wear. Each ready theme lives in themes/<id>/ with theme.css and views.js.
export const THEMES = [
  { id: 'gumball', name: 'Gumball Rx', tagline: 'Twist the knob, collect your haul.', ready: true,
    swatch: ['#FFF5E8', '#1D2340', '#E63B2E', '#F2B84B', '#7CCBFF'], theme: '#FFF5E8' },
  { id: 'lidbox', name: 'Lidbox', tagline: 'A weekly pill box with lids that pop.', ready: false,
    swatch: ['#0E1B2C', '#F1E6CF', '#D04621', '#2A3D5A', '#F2774E'], theme: '#0E1B2C' },
  { id: 'strike', name: 'Strike Anywhere', tagline: 'Every dose is a match you light.', ready: false,
    swatch: ['#13203A', '#F4E9D4', '#D9452B', '#F2B84B', '#2B3A5C'], theme: '#13203A' },
  { id: 'popsheet', name: 'Pop Sheet', tagline: 'A blister pack you pop, one dose at a time.', ready: false,
    swatch: ['#EEF1F6', '#C3CBE2', '#1D2B6B', '#E63B2E', '#FFFFFF'], theme: '#EEF1F6' },
  { id: 'sunarc', name: 'Sun Arc', tagline: 'A smiling sun walks across your day.', ready: false,
    swatch: ['#F4EBDD', '#1B2440', '#F26B3A', '#F2B84B', '#8FB8E8'], theme: '#F4EBDD' },
  { id: 'dailydose', name: 'The Daily Dose', tagline: 'Your doses, front-page news.', ready: false,
    swatch: ['#F3EFE6', '#1A1A1A', '#B3261E', '#D8D2C4', '#FFFFFF'], theme: '#F3EFE6' }
];
export const themeById = id => THEMES.find(t => t.id === id && t.ready) || THEMES[0];
