# Rasterises the countries Anshul has lived in (R) and visited (G) into an
# equirectangular mask for the globe, from Natural Earth (public domain):
# ne_50m_admin_0_map_units for most countries and, for India, the India
# point-of-view boundaries in ne_10m_admin_0_countries_ind.
# usage: python3 scripts/build-visited-mask.py <map_units.geojson> <countries_ind.geojson> public/assets/earth/visited-4k.webp
import json, sys
from PIL import Image, ImageDraw, ImageFilter, ImageChops
W,H=8192,4096
HOME={"IND","ARE"}
VISIT={"LKA","SGP","MYS","THA","AUS","USA","FXX","CHE","DEU","AUT","NLD","CZE","HUN","ENG","SCT","TUR"}
mu=json.load(open(sys.argv[1])); ind=json.load(open(sys.argv[2]))
def polys(geom):
    if geom['type']=='Polygon': yield geom['coordinates']
    else:
        for p in geom['coordinates']: yield p
def px(lon,lat): return ((lon+180)/360*W,(90-lat)/180*H)
def draw(img,geom):
    d=ImageDraw.Draw(img)
    for p in polys(geom):
        d.polygon([px(*c[:2]) for c in p[0]],fill=255)
        for hole in p[1:]: d.polygon([px(*c[:2]) for c in hole],fill=0)
home=Image.new('L',(W,H)); visit=Image.new('L',(W,H))
found=set()
for f in mu['features']:
    g=f['properties']['GU_A3']
    if g in VISIT: draw(visit,f['geometry']); found.add(g)
    if g=='ARE': draw(home,f['geometry']); found.add(g)
for f in ind['features']:
    if f['properties']['ADM0_A3']=='IND': draw(home,f['geometry']); found.add('IND')
print('missing',(HOME|VISIT)-found)
# B: a wide halo around every marked country, so even Singapore shows as a glow.
both=ImageChops.lighter(home,visit)
glow=ImageChops.lighter(both.filter(ImageFilter.GaussianBlur(28)).point(lambda v:min(255,v*2.2)),both.filter(ImageFilter.GaussianBlur(10)))
home=home.filter(ImageFilter.GaussianBlur(5)); visit=visit.filter(ImageFilter.GaussianBlur(5))
out=Image.merge('RGB',[home,visit,glow]).resize((4096,2048),Image.LANCZOS)
out.save(sys.argv[3],lossless=True,method=6)
