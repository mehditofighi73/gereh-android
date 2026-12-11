from pathlib import Path
import cairosvg
root = Path(__file__).resolve().parents[1]
assets = root / "assets"
output = root / "public" / "assets"
output.mkdir(parents=True, exist_ok=True)
cairosvg.svg2png(url=str(assets / "icon.svg"), write_to=str(output / "icon-192.png"), output_width=192, output_height=192)
cairosvg.svg2png(url=str(assets / "icon.svg"), write_to=str(output / "icon-512.png"), output_width=512, output_height=512)
cairosvg.svg2png(url=str(assets / "icon-maskable.svg"), write_to=str(output / "icon-maskable-512.png"), output_width=512, output_height=512)
print("Generated PWA icons: 192px, 512px and maskable 512px.")
