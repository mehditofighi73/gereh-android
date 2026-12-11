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

// Unlockable palette that keeps the established Girih board language.
THEMES.midnight = {
  ...THEMES.dark,
  bg0: '#050914',
  bg1: '#101a32',
  boardBg: 'rgba(126,165,255,0.045)',
  boardEdge: 'rgba(153,185,255,0.20)',
  socket: 'rgba(153,185,255,0.055)',
  socketEdge: 'rgba(153,185,255,0.12)',
  wall: '#152441',
  wallEdge: 'rgba(153,185,255,0.25)',
  wallInk: 'rgba(185,205,255,0.30)',
  ink: '#e8efff',
  inkSoft: 'rgba(220,230,255,0.62)',
  gold: '#8faeff',
  goldSoft: 'rgba(115,151,255,0.22)',
  shadow: 'rgba(0,0,0,0.62)',
  strandShade: 0.58,
};
