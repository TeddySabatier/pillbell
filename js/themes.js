import { L } from './i18n.js';
// The designs the app can wear. Each ready theme lives in themes/<id>/ with theme.css and views.js.
export const THEMES = [
  { id: 'gumball', name: 'Gumball Rx', tagline: L('Twist the knob, collect your haul.', 'Tourne la manivelle, ramasse ta récolte.'), ready: true,
    swatch: ['#FFF5E8', '#1D2340', '#E63B2E', '#F2B84B', '#7CCBFF'], theme: '#FFF5E8' },
  { id: 'lidbox', name: 'Lidbox', tagline: L('A weekly pill box with lids that pop.', 'Un pilulier de la semaine aux couvercles qui sautent.'), ready: true,
    swatch: ['#0E1B2C', '#F1E6CF', '#D04621', '#2A3D5A', '#F2774E'], theme: '#0E1B2C' },
  { id: 'strike', name: 'Strike Anywhere', tagline: L('Every dose is a match you light.', 'Chaque prise est une allumette que tu craques.'), ready: true,
    swatch: ['#0F1730', '#F3E9D2', '#F0532E', '#E7CFA0', '#FFB27A'], theme: '#0F1730' },
  { id: 'popsheet', name: 'Pop Sheet', tagline: L('A blister pack you pop, one dose at a time.', 'Une plaquette qu’on fait éclater, une prise à la fois.'), ready: true,
    swatch: ['#1C2541', '#F4EEE4', '#F0683F', '#C3C9D2', '#F5B7A1'], theme: '#1C2541' },
  { id: 'sunarc', name: 'Sun Arc', tagline: L('A smiling sun walks across your day.', 'Un soleil souriant traverse ta journée.'), ready: true,
    swatch: ['#FBEFD9', '#1B2440', '#F26B3A', '#F2B84B', '#8FB8E8'], theme: '#FBEFD9' },
  { id: 'dailydose', name: 'The Daily Dose', tagline: L('Your doses, front-page news.', 'Tes prises font la une.'), ready: true,
    swatch: ['#F3EFE6', '#1A1A1A', '#B3261E', '#2945A0', '#F4D35E'], theme: '#F3EFE6' }
];
export const themeById = id => THEMES.find(t => t.id === id && t.ready) || THEMES[0];
