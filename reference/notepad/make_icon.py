"""Draws icon.ico (green rounded square with a white check)."""
from PIL import Image, ImageDraw

S = 256
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
d.rounded_rectangle((16, 16, S - 16, S - 16), radius=56, fill=(58, 143, 92))
d.line([(72, 132), (112, 172), (186, 92)], fill="white", width=26, joint="curve")
for x, y in [(72, 132), (186, 92)]:
    d.ellipse((x - 13, y - 13, x + 13, y + 13), fill="white")
img.save("icon.ico", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
