// araclar/tema_uret.py üretir (kaynak: tasarim/temalar/temalar.json); elle düzenlemeyin.
const TEMALAR = {
 "grafit": {
  "ad": "Grafit & Turuncu",
  "mod": "koyu",
  "yazi": "\"Space Grotesk\", -apple-system, BlinkMacSystemFont, \"Segoe UI\", Roboto, sans-serif",
  "renk": {
   "bg": "#111316",
   "text": "#f4f4f5",
   "muted": "#a1a1aa",
   "surface": "rgba(255,255,255,0.045)",
   "border": "rgba(255,255,255,0.09)",
   "accent": "#ff7a1a",
   "onAccent": "#1a0d03",
   "accentSoft": "rgba(255,122,26,0.14)",
   "good": "#4ade80",
   "ring": "#ff7a1a",
   "ringRest": "#2a2d33",
   "field": "rgba(255,255,255,0.06)"
  }
 },
 "acik_saha": {
  "ad": "Açık Saha",
  "mod": "acik",
  "yazi": "\"Inter\", -apple-system, BlinkMacSystemFont, \"Segoe UI\", Roboto, sans-serif",
  "renk": {
   "bg": "#f3efe6",
   "text": "#1c1917",
   "muted": "#57534e",
   "surface": "#fbf9f4",
   "border": "rgba(28,25,23,0.10)",
   "accent": "#0f766e",
   "onAccent": "#ffffff",
   "accentSoft": "rgba(15,118,110,0.10)",
   "good": "#15803d",
   "ring": "#0f766e",
   "ringRest": "#e4ddd0",
   "field": "#ffffff"
  }
 },
 "zumrut": {
  "ad": "Zümrüt Derinlik",
  "mod": "koyu",
  "yazi": "\"Manrope\", -apple-system, BlinkMacSystemFont, \"Segoe UI\", Roboto, sans-serif",
  "renk": {
   "bg": "#061416",
   "text": "#ecfeff",
   "muted": "#9cc3c3",
   "surface": "rgba(20,60,62,0.35)",
   "border": "rgba(94,234,212,0.16)",
   "accent": "#2dd4bf",
   "onAccent": "#032321",
   "accentSoft": "rgba(45,212,191,0.14)",
   "good": "#a3e635",
   "ring": "#2dd4bf",
   "ringRest": "#16393a",
   "field": "rgba(6,30,32,0.7)"
  }
 },
 "toprak": {
  "ad": "Toprak & Okr",
  "mod": "koyu",
  "yazi": "\"IBM Plex Sans\", -apple-system, BlinkMacSystemFont, \"Segoe UI\", Roboto, sans-serif",
  "renk": {
   "bg": "#1a1410",
   "text": "#f5ede3",
   "muted": "#bba98f",
   "surface": "rgba(58,44,32,0.55)",
   "border": "rgba(224,168,74,0.16)",
   "accent": "#e0a84a",
   "onAccent": "#2a1a05",
   "accentSoft": "rgba(224,168,74,0.14)",
   "good": "#9bd17a",
   "ring": "#e0a84a",
   "ringRest": "#3a2c20",
   "field": "rgba(36,27,20,0.85)"
  }
 },
 "beton": {
  "ad": "Beton & Sinyal Sarısı",
  "mod": "acik",
  "yazi": "\"Archivo\", -apple-system, BlinkMacSystemFont, \"Segoe UI\", Roboto, sans-serif",
  "renk": {
   "bg": "#e7e5e1",
   "text": "#1c1917",
   "muted": "#57534e",
   "surface": "#f5f4f1",
   "border": "rgba(28,25,23,0.12)",
   "accent": "#1c1917",
   "onAccent": "#facc15",
   "accentSoft": "rgba(250,204,21,0.35)",
   "good": "#15803d",
   "ring": "#1c1917",
   "ringRest": "#d6d3cd",
   "field": "#ffffff"
  }
 },
 "indigo": {
  "ad": "İndigo Sismik",
  "mod": "koyu",
  "yazi": "\"Sora\", -apple-system, BlinkMacSystemFont, \"Segoe UI\", Roboto, sans-serif",
  "renk": {
   "bg": "#0d0a1c",
   "text": "#f5f3ff",
   "muted": "#b3aad6",
   "surface": "rgba(139,92,246,0.08)",
   "border": "rgba(196,181,253,0.16)",
   "accent": "#a78bfa",
   "onAccent": "#1a1033",
   "accentSoft": "rgba(167,139,250,0.14)",
   "good": "#4ade80",
   "ring": "#a78bfa",
   "ringRest": "#241d40",
   "field": "rgba(20,15,45,0.8)"
  }
 },
 "kizil_kanyon": {
  "ad": "Kızıl Kanyon",
  "mod": "koyu",
  "yazi": "\"Outfit\", -apple-system, BlinkMacSystemFont, \"Segoe UI\", Roboto, sans-serif",
  "renk": {
   "bg": "#170c0b",
   "text": "#fdf0ec",
   "muted": "#d0a89e",
   "surface": "rgba(69,35,29,0.45)",
   "border": "rgba(251,113,85,0.16)",
   "accent": "#fb7155",
   "onAccent": "#2a0c06",
   "accentSoft": "rgba(251,113,85,0.14)",
   "good": "#86efac",
   "ring": "#fb7155",
   "ringRest": "#3a1d19",
   "field": "rgba(40,18,16,0.85)"
  }
 },
 "buzul": {
  "ad": "Buzul",
  "mod": "acik",
  "yazi": "\"Plus Jakarta Sans\", -apple-system, BlinkMacSystemFont, \"Segoe UI\", Roboto, sans-serif",
  "renk": {
   "bg": "#f4f8fd",
   "text": "#0b1b3a",
   "muted": "#475a7a",
   "surface": "#ffffff",
   "border": "rgba(11,27,58,0.10)",
   "accent": "#1d4ed8",
   "onAccent": "#ffffff",
   "accentSoft": "rgba(29,78,216,0.08)",
   "good": "#15803d",
   "ring": "#1d4ed8",
   "ringRest": "#dde6f3",
   "field": "#ffffff"
  }
 },
 "zumrut_gece": {
  "ad": "Zümrüt Gece (topoğrafik)",
  "mod": "koyu",
  "yazi": "\"Manrope\", -apple-system, BlinkMacSystemFont, \"Segoe UI\", Roboto, sans-serif",
  "renk": {
   "bg": "#04100e",
   "text": "#ecfdf5",
   "muted": "#94bfb0",
   "surface": "rgba(16,185,129,0.07)",
   "border": "rgba(110,231,183,0.16)",
   "accent": "#34d399",
   "onAccent": "#022c1f",
   "accentSoft": "rgba(52,211,153,0.13)",
   "good": "#a3e635",
   "ring": "#34d399",
   "ringRest": "#123027",
   "field": "rgba(4,24,20,0.85)"
  }
 },
 "zumrut_aydinlik": {
  "ad": "Zümrüt Aydınlık",
  "mod": "acik",
  "yazi": "\"Manrope\", -apple-system, BlinkMacSystemFont, \"Segoe UI\", Roboto, sans-serif",
  "renk": {
   "bg": "#eef7f4",
   "text": "#06281f",
   "muted": "#3f6258",
   "surface": "#ffffff",
   "border": "rgba(6,40,31,0.10)",
   "accent": "#047857",
   "onAccent": "#ffffff",
   "accentSoft": "rgba(4,120,87,0.09)",
   "good": "#15803d",
   "ring": "#047857",
   "ringRest": "#d5e8e1",
   "field": "#ffffff"
  }
 },
 "antrasit_lime": {
  "ad": "Antrasit & Lime (log eğrisi)",
  "mod": "koyu",
  "yazi": "\"JetBrains Mono\", -apple-system, BlinkMacSystemFont, \"Segoe UI\", Roboto, sans-serif",
  "renk": {
   "bg": "#0c0d0c",
   "text": "#f4f7ef",
   "muted": "#a3a99b",
   "surface": "rgba(255,255,255,0.04)",
   "border": "rgba(163,230,53,0.14)",
   "accent": "#a3e635",
   "onAccent": "#141a05",
   "accentSoft": "rgba(163,230,53,0.10)",
   "good": "#a3e635",
   "ring": "#a3e635",
   "ringRest": "#23261f",
   "field": "rgba(255,255,255,0.04)"
  }
 },
 "volkanik": {
  "ad": "Volkanik Bazalt",
  "mod": "koyu",
  "yazi": "\"Rubik\", -apple-system, BlinkMacSystemFont, \"Segoe UI\", Roboto, sans-serif",
  "renk": {
   "bg": "#0e0c0c",
   "text": "#fdf2ec",
   "muted": "#c2a89d",
   "surface": "rgba(255,255,255,0.045)",
   "border": "rgba(251,146,60,0.16)",
   "accent": "#f97316",
   "onAccent": "#2a0e02",
   "accentSoft": "rgba(249,115,22,0.13)",
   "good": "#86efac",
   "ring": "#f97316",
   "ringRest": "#2b201c",
   "field": "rgba(20,15,14,0.85)"
  }
 }
};
const VARSAYILAN_TEMA = "zumrut", VARSAYILAN_KOYU = "zumrut", VARSAYILAN_ACIK = "zumrut_aydinlik";
