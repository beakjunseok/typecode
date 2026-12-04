"""Gemini 그림 오른쪽 아래의 반투명 별(✦) 표시를 원본에서 정확히 걷어 내고, 게임에 쓰는 webp의 그 자리만 바꿔 넣는다.

예전에는 별 자리를 inpaint로 뭉개서 테두리·키 줄눈이 얼룩처럼 번졌다. 이번엔 별이
'흰색을 일정한 투명도(alpha)로 덮은 것'이라는 점을 써서 원래 픽셀을 되살린다.
  덮인 색 W = 원래 색 I × (1 − a) + 255 × a  →  I = (W − 255a) / (1 − a)
alpha 지도는 같은 크기 원본들 중 별 둘레가 평평한 그림들에서 추정한 값의 중앙값이다.

사용: python3 scripts/remove-gemini-mark.py <Gemini 원본 폴더> [--board-src <키보드 원본 png 폴더>] [--preview <폴더>]
  원본 폴더의 그림을 게임 webp(public/skins/board, public/art)와 맞춰 보고, 짝이 맞는 것만 고친다.
  --preview 를 주면 파일은 건드리지 않고 고치기 전·후 비교 그림만 만든다.
시간: 그림 크기 종류마다 O(원본 수 × 그림 넓이), 짝 찾기는 O(대상 수 × 원본 수 × 그림 넓이).
"""
import collections
import sys
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent.parent
TARGET_DIRS = {ROOT / 'public' / 'skins' / 'board': 86, ROOT / 'public' / 'art': 84}
# 원본 크기(높이, 너비)별 별 위치 어림값(가운데 x, y)과 별 반지름. 정확한 자리는 alpha 지도로 다시 맞춘다
MARK_GUESS = {(572, 1024): (934, 482, 26), (1024, 1024): (904, 903, 34), (1024, 765): (662, 921, 30)}
WINDOW = 60          # alpha 지도 반지름(가운데에서 ±60px)
MATCH_LIMIT = 0.02   # 짝 맞추기 허용 오차(TM_SQDIFF_NORMED)
IMAGE_SUFFIXES = ('.png', '.jpg', '.jpeg', '.webp')


def read(path):
    image = cv2.imread(str(path), cv2.IMREAD_COLOR)
    if image is None:
        raise FileNotFoundError(path)
    return image


def load_originals(folder):
    """원본 폴더의 그림을 읽는다(별을 찍는 크기만). 반환: [(경로, 그림)]"""
    originals = []
    for path in sorted(Path(folder).iterdir()):
        if path.suffix.lower() not in IMAGE_SUFFIXES:
            continue
        image = cv2.imread(str(path), cv2.IMREAD_COLOR)
        if image is not None and image.shape[:2] in MARK_GUESS:
            originals.append((path, image))
    return originals


def estimate_alpha(images, guess):
    """같은 크기 원본들에서 별 alpha 지도를 추정한다. 둘레가 가장 평평한 그림들의 추정값 중앙값을 쓴다."""
    center_x, center_y, radius = guess
    estimates, roughness = [], []
    for image in images:
        mask = np.zeros(image.shape[:2], np.uint8)
        cv2.circle(mask, (center_x, center_y), radius, 255, -1)
        ring = (cv2.dilate(mask, np.ones((15, 15), np.uint8)) > 0) & (mask == 0)
        roughness.append(image[ring].astype(np.float32).std(axis=0).mean())
        background = cv2.inpaint(image, mask, 10, cv2.INPAINT_TELEA).astype(np.float32)
        alpha = ((image.astype(np.float32) - background) / np.maximum(255 - background, 20)).mean(axis=2)
        estimates.append(alpha[center_y - WINDOW:center_y + WINDOW, center_x - WINDOW:center_x + WINDOW])
    if not estimates:
        raise ValueError('alpha를 추정할 원본이 없음')
    flattest = np.argsort(roughness)[:max(3, min(15, len(estimates) // 2))]
    alpha = np.median(np.array(estimates)[flattest], axis=0)
    return np.where(alpha > 0.05, alpha, 0).astype(np.float32)


def place_alpha(shape, alpha, guess, shift=(0, 0)):
    """alpha 지도를 그림 크기 판에 놓는다(그림 밖으로 나가는 부분은 버린다)."""
    center_x, center_y, _ = guess
    board = np.zeros(shape[:2], np.float32)
    top, left = center_y - WINDOW + shift[1], center_x - WINDOW + shift[0]
    y1, x1 = max(0, top), max(0, left)
    y2, x2 = min(shape[0], top + alpha.shape[0]), min(shape[1], left + alpha.shape[1])
    board[y1:y2, x1:x2] = alpha[y1 - top:y2 - top, x1 - left:x2 - left]
    return board


def remove_mark(image, alpha, guess):
    """별을 걷어 낸 그림. 추정한 alpha 그대로 되돌린 뒤(위치·세기를 그림마다 맞추면 오히려 어긋났다),
    별 윤곽 2~3px(압축으로 alpha가 어긋난 곳)만 무늬를 잇는 FSR inpaint로 다듬는다. 계산은 별 둘레 창에서만 한다."""
    center_x, center_y, radius = guess
    margin = WINDOW + 20
    x1, y1 = max(0, center_x - margin), max(0, center_y - margin)
    x2, y2 = min(image.shape[1], center_x + margin), min(image.shape[0], center_y + margin)
    window = image[y1:y2, x1:x2]
    placed = place_alpha(image.shape, alpha, guess)[y1:y2, x1:x2][..., None]
    restored = np.clip((window.astype(np.float32) - 255 * placed) / np.maximum(1 - placed, 0.05), 0, 255).astype(np.uint8)
    star = (placed[..., 0] > 0.04).astype(np.uint8) * 255
    band = cv2.dilate(star, np.ones((5, 5), np.uint8)) - cv2.erode(star, np.ones((3, 3), np.uint8))
    smoothed = np.zeros_like(restored)
    cv2.xphoto.inpaint(restored, np.where(band > 0, 0, 255).astype(np.uint8), smoothed, cv2.xphoto.INPAINT_FSR_FAST)
    result = image.copy()
    result[y1:y2, x1:x2] = smoothed
    return result


def find_in_original(target, originals, scales_for):
    """게임 webp가 어느 원본을 몇 배로 줄여 어디를 잘라 낸 것인지 찾는다. 반환: (점수, 원본 경로, 배율, (x, y)) 또는 None"""
    gray = lambda image: cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    target_gray = gray(target)
    best = None
    for path, original in originals:
        for scale in scales_for(target, original):
            resized = original if scale == 1 else cv2.resize(original, (round(original.shape[1] * scale), round(original.shape[0] * scale)), interpolation=cv2.INTER_AREA)
            if resized.shape[0] < target.shape[0] or resized.shape[1] < target.shape[1]:
                continue
            score, _, location, _ = cv2.minMaxLoc(cv2.matchTemplate(gray(resized), target_gray, cv2.TM_SQDIFF_NORMED))
            if best is None or score < best[0]:
                best = (score, path, scale, location)
    return best if best and best[0] <= MATCH_LIMIT else None


def candidate_scales(target, original):
    """그대로 잘라 썼거나(1배), 너비·높이 중 하나에 맞춰 줄인 경우."""
    scales = {1.0, target.shape[1] / original.shape[1], target.shape[0] / original.shape[0]}
    return [scale for scale in scales if scale <= 1.001]


def find_local(target, original, guess):
    """키를 옮겨 다시 그린 키보드처럼 그림 전체는 안 맞아도, 별 바로 위쪽 띠(테두리·마지막 줄 키)로 자리를 찾는다.
    별이 그림 아래 끝에 걸려 잘린 경우가 많아 별 아래쪽은 쓰지 않는다.
    반환: (평균 색 차이, (x, y) target의 (0, 0)이 원본에서 놓이는 위치) 또는 None"""
    center_x, center_y, _ = guess
    x1, y1 = max(0, center_x - 120), max(0, center_y - 70)
    x2, y2 = min(original.shape[1], center_x + 30), max(0, center_y - 30)
    template = original[y1:y2, x1:x2]
    if template.size == 0 or template.shape[0] > target.shape[0] or template.shape[1] > target.shape[1]:
        return None
    _, _, location, _ = cv2.minMaxLoc(cv2.matchTemplate(target, template, cv2.TM_SQDIFF))
    found = target[location[1]:location[1] + template.shape[0], location[0]:location[0] + template.shape[1]]
    difference = float(np.abs(found.astype(np.float32) - template.astype(np.float32)).mean())
    return difference, (x1 - location[0], y1 - location[1])


def patch_target(target, cleaned, scale, location, guess):
    """고친 원본을 같은 배율·자리로 옮겨 webp의 별 둘레만 바꿔 넣는다(경계 6px은 섞는다). 바뀐 자리가 없으면 None"""
    resized = cleaned if scale == 1 else cv2.resize(cleaned, (round(cleaned.shape[1] * scale), round(cleaned.shape[0] * scale)), interpolation=cv2.INTER_AREA)
    offset_x, offset_y = location
    # 원본에서 (offset_x, offset_y)가 target의 (0, 0). 음수여도 되게 평행 이동으로 잘라 온다
    piece = cv2.warpAffine(resized, np.float32([[1, 0, -offset_x], [0, 1, -offset_y]]), (target.shape[1], target.shape[0]), flags=cv2.INTER_NEAREST, borderMode=cv2.BORDER_REPLICATE)
    center_x, center_y, radius = guess
    center = (round(center_x * scale) - offset_x, round(center_y * scale) - offset_y)
    # 예전 inpaint 얼룩이 별보다 넓게 번져 있어 둘레까지 넉넉히 바꾼다
    reach = round((radius + 26) * scale)
    if not (-reach < center[0] < target.shape[1] + reach and -reach < center[1] < target.shape[0] + reach):
        return None
    mask = np.zeros(target.shape[:2], np.float32)
    cv2.circle(mask, center, reach, 1.0, -1)
    mask = cv2.GaussianBlur(mask, (0, 0), 3)[..., None]
    return np.clip(target.astype(np.float32) * (1 - mask) + piece.astype(np.float32) * mask, 0, 255).astype(np.uint8), center, reach


def save_preview(folder, name, before, after, center, reach):
    """고치기 전·후를 나란히(별 둘레 3배 확대) 저장한다."""
    folder.mkdir(parents=True, exist_ok=True)
    pad = reach + 30
    x1, y1 = max(0, center[0] - pad), max(0, center[1] - pad)
    x2, y2 = min(before.shape[1], center[0] + pad), min(before.shape[0], center[1] + pad)
    zoom = lambda image: cv2.resize(image[y1:y2, x1:x2], None, fx=3, fy=3, interpolation=cv2.INTER_NEAREST)
    cv2.imwrite(str(folder / f'{name}.png'), np.hstack([zoom(before), np.full((zoom(before).shape[0], 6, 3), 255, np.uint8), zoom(after)]))


def main(arguments):
    options = {}
    for flag in ('--board-src', '--preview'):
        if flag in arguments:
            index = arguments.index(flag)
            options[flag] = Path(arguments[index + 1])
            arguments = arguments[:index] + arguments[index + 2:]
    if len(arguments) != 1:
        raise SystemExit(__doc__)
    originals = load_originals(arguments[0])
    by_shape = collections.defaultdict(list)
    for _, image in originals:
        by_shape[image.shape[:2]].append(image)
    alphas = {shape: estimate_alpha(images, MARK_GUESS[shape]) for shape, images in by_shape.items()}
    cleaned_cache = {}

    def cleaned_of(path, image):
        if path not in cleaned_cache:
            cleaned_cache[path] = remove_mark(image, alphas[image.shape[:2]], MARK_GUESS[image.shape[:2]])
        return cleaned_cache[path]

    lookup = dict(originals)
    preview = options.get('--preview')
    # 키보드 원본 png 이름 → Gemini 원본(같은 크기, 별 자리 빼고 똑같은 그림)
    board_original = {}
    if options.get('--board-src'):
        for png in sorted(options['--board-src'].glob('*.png')):
            source = read(png)
            match = find_in_original(source, originals, lambda target, original: [1.0] if target.shape == original.shape else [])
            if match:
                board_original[png.stem] = match[1]
    for folder, quality in TARGET_DIRS.items():
        for target_path in sorted(folder.glob('*.webp')):
            target = read(target_path)
            match = find_in_original(target, originals, candidate_scales)
            if not match:
                # 키를 다시 맞춘 키보드: 같은 이름(또는 '이름-v2' 같은 변형) 원본의 별 둘레만 맞춰 본다
                local = []
                for stem, source_path in board_original.items():
                    if stem == target_path.stem or stem.startswith(target_path.stem + '-'):
                        found = find_local(target, lookup[source_path], MARK_GUESS[lookup[source_path].shape[:2]])
                        if found:
                            local.append((found[0], source_path, 1.0, found[1]))
                local = [entry for entry in local if entry[0] < 6]
                match = min(local, key=lambda entry: entry[0]) if local else None
            if not match:
                print(f'{target_path.name}: 맞는 원본 없음 — 그대로')
                continue
            score, source_path, scale, location = match
            original = lookup[source_path]
            guess = MARK_GUESS[original.shape[:2]]
            patched = patch_target(target, cleaned_of(source_path, original), scale, location, guess)
            if patched is None:
                print(f'{target_path.name}: 별 자리가 잘려 나가 있음 — 그대로')
                continue
            image, center, reach = patched
            print(f'{target_path.name}: {source_path.name} ×{scale:.3f} @{location}')
            if preview:
                save_preview(preview, target_path.stem, target, image, center, reach)
            elif not cv2.imwrite(str(target_path), image, [cv2.IMWRITE_WEBP_QUALITY, quality]):
                raise RuntimeError(f'저장 실패: {target_path}')
    # 키보드 원본 png(fit-board.py 입력)도 고쳐 둔다: 다시 만들 때 얼룩이 되살아나지 않게
    board_source = options.get('--board-src')
    if board_source and not preview:
        for png in sorted(board_source.glob('*.png')):
            source = read(png)
            if source.shape[:2] not in MARK_GUESS:
                continue
            match = find_in_original(source, originals, lambda target, original: [1.0] if target.shape == original.shape else [])
            if match:
                cv2.imwrite(str(png), cleaned_of(match[1], lookup[match[1]]))
                print(f'원본 {png.name}: 고침')


if __name__ == '__main__':
    main(sys.argv[1:])
