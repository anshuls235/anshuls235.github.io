# build.sh [maps]: everything the page needs, from the scan. `maps` redraws colour and hair only. Set BUST, FIRST and OUT (see where.py); run from the working folder.
set -e; HERE=$(cd "$(dirname "$0")" && pwd); P="${PYTHON:-python3}"; run(){ echo "— $1"; "$P" "$HERE/$1.py" "${@:2}"; }
if [ "$1" != maps ]; then
  run align0; run align; run jaw; run skinmesh; run carry; run overlap; cp skinmesh2.npz skinmesh2a.npz; run skull
  for w in "colour 2048" "normal 2048" "oldface 2048"; do run facebake $w; done
  run facemaps plain; run refview look_fm.png look_ref.png; run lmrun; run selfie; run selfcam; run thick; run facemaps plain
fi
[ -f skinmesh2a.npz ] && cp skinmesh2a.npz skinmesh2.npz; run band; run lidmesh; [ -f bk_ao.npy ] || run facebake ao 1024
run guides; run smile; run shapes; run lids; run strands; run facemaps; run packmaps "$OUT"; run pack_captain "$OUT/captain.bin"
