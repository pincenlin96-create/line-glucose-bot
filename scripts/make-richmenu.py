# 產生圖文選單圖片（2500x1686，3x2 格），並輸出成 src/richmenu-image.js
# 用法：python3 scripts/make-richmenu.py
import base64, io, os
from PIL import Image, ImageDraw, ImageFont

W, H = 2500, 1686
FONT = '/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc'
cells = [
    ('量血糖', '量完打數字就好', '#E8505B'),
    ('吃飯', '吃什麼、吃多少', '#F39C35'),
    ('吃藥', '照平常吃了嗎', '#3F8EDB'),
    ('運動', '走路、12分鐘', '#2EAD6B'),
    ('其他', '喝水、體重、心情', '#8E6CCF'),
    ('看紀錄', '今天、這週', '#4A5568'),
]
img = Image.new('RGB', (W, H), '#FFFFFF')
d = ImageDraw.Draw(img)
big = ImageFont.truetype(FONT, 210)
small = ImageFont.truetype(FONT, 88)
cw, ch = W // 3, H // 2
pad = 22
for i, (label, sub, color) in enumerate(cells):
    x, y = (i % 3) * cw, (i // 3) * ch
    d.rounded_rectangle([x + pad, y + pad, x + cw - pad, y + ch - pad], radius=60, fill=color)
    cx = x + cw / 2
    d.text((cx, y + ch * 0.42), label, font=big, fill='#FFFFFF', anchor='mm')
    d.text((cx, y + ch * 0.74), sub, font=small, fill='#FFFFFF', anchor='mm')
buf = io.BytesIO()
img.save(buf, 'PNG', optimize=True)
data = buf.getvalue()
here = os.path.dirname(os.path.abspath(__file__))
img.save(os.path.join(here, 'richmenu.png'))
with open(os.path.join(here, '..', 'src', 'richmenu-image.js'), 'w') as f:
    f.write('// 由 scripts/make-richmenu.py 產生，請勿手動修改\n')
    f.write(f'export const RICHMENU_PNG_BASE64 = "{base64.b64encode(data).decode()}";\n')
print(len(data), 'bytes')
