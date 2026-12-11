from pathlib import Path
import cairosvg
from PIL import Image
from io import BytesIO

root = Path(__file__).resolve().parents[1]
svg = (root / 'assets/icon.svg').read_bytes()
icon = Image.open(BytesIO(cairosvg.svg2png(bytestring=svg, output_width=1024, output_height=1024))).convert('RGBA')

# Generate PWA PNG icons before Vite copies the public directory.
web_assets = root / 'public' / 'assets'
web_assets.mkdir(parents=True, exist_ok=True)
for size in (192, 512):
    icon.resize((size, size), Image.Resampling.LANCZOS).save(web_assets / ('icon-' + str(size) + '.png'))

# The maskable variant uses a full-bleed background and a centered motif.
maskable_svg = svg.replace(b'<rect width="512" height="512" rx="112"', b'<rect width="512" height="512"')
if maskable_svg == svg:
    raise SystemExit('Could not create the full-bleed maskable icon from assets/icon.svg.')
maskable_png = cairosvg.svg2png(bytestring=maskable_svg, output_width=512, output_height=512)
Image.open(BytesIO(maskable_png)).convert('RGBA').save(web_assets / 'icon-512-maskable.png')

# Android launcher resources are generated after the native platform is created.
android = root / 'android' / 'app' / 'src' / 'main' / 'res'
if android.exists():
    for density, size in [('mdpi', 48), ('hdpi', 72), ('xhdpi', 96), ('xxhdpi', 144), ('xxxhdpi', 192)]:
        folder = android / ('mipmap-' + density)
        folder.mkdir(parents=True, exist_ok=True)
        icon.resize((size, size), Image.Resampling.LANCZOS).save(folder / 'ic_launcher.png')
        icon.resize((size, size), Image.Resampling.LANCZOS).save(folder / 'ic_launcher_round.png')

    folder = android / 'mipmap-anydpi-v26'
    folder.mkdir(parents=True, exist_ok=True)
    adaptive = '<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@color/gereh_launcher_background" />\n    <foreground android:drawable="@drawable/gereh_launcher_foreground" />\n</adaptive-icon>\n'
    (folder / 'ic_launcher.xml').write_text(adaptive)
    (folder / 'ic_launcher_round.xml').write_text(adaptive)

    drawable = android / 'drawable-nodpi'
    drawable.mkdir(parents=True, exist_ok=True)
    icon.resize((432, 432), Image.Resampling.LANCZOS).save(drawable / 'gereh_launcher_foreground.png')
    colors = android / 'values'
    colors.mkdir(parents=True, exist_ok=True)
    (colors / 'gereh_colors.xml').write_text('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="gereh_launcher_background">#0B1120</color>\n</resources>\n')

print('Generated PWA PNG icons' + (' and Android launcher resources.' if android.exists() else '.'))
