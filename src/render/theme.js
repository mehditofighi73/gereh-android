// Colour palettes for the canvas board.

export const STRAND_COLORS = [
  '#2fb8a6', // turquoise
  '#3f6fd8', // lapis
  '#e0662f', // terracotta
  '#e8b23c', // saffron
  '#c8384f', // garnet
  '#59b56f', // jade
  '#9b6ede', // violet
  '#d98b3a', // copper
  '#ef7d96', // rose
  '#4fa8d8', // sky
  '#8f9a3c', // olive
  '#cfd3d8', // ivory
];

export const THEMES = {
  dark: {
    bg0: '#0b1120',
    bg1: '#16223a',
    boardBg: 'rgba(255,255,255,0.028)',
    boardEdge: 'rgba(242,234,217,0.10)',
    socket: 'rgba(255,255,255,0.035)',
    socketEdge: 'rgba(242,234,217,0.07)',
    wall: '#18203a',
    wallEdge: 'rgba(242,234,217,0.16)',
    wallInk: 'rgba(242,234,217,0.22)',
    ink: '#f2ead9',
    inkSoft: 'rgba(242,234,217,0.55)',
    gold: '#e0a13c',
    goldSoft: 'rgba(224,161,60,0.22)',
    shadow: 'rgba(0,0,0,0.5)',
    strandShade: 0.55,
  },
  light: {
    bg0: '#efe4ce',
    bg1: '#e2d2b4',
    boardBg: 'rgba(35,32,26,0.035)',
    boardEdge: 'rgba(35,32,26,0.12)',
    socket: 'rgba(35,32,26,0.05)',
    socketEdge: 'rgba(35,32,26,0.08)',
    wall: '#d8c8a8',
    wallEdge: 'rgba(35,32,26,0.18)',
    wallInk: 'rgba(35,32,26,0.24)',
    ink: '#23201a',
    inkSoft: 'rgba(35,32,26,0.55)',
    gold: '#b9791c',
    goldSoft: 'rgba(185,121,28,0.2)',
    shadow: 'rgba(90,70,40,0.28)',
    strandShade: 0.72,
  },
};
