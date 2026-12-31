"""Telecharge les 2 images free-exercise-db (Unlicense) et fabrique un webp anime 2 frames
400x267, comme les visuels existants. Usage : py -I build_gym_webp.py <dossier_sortie_exo> <dossier_sortie_gym>"""
import io, sys, urllib.request
from PIL import Image

BASE = "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/"

EXO = {
    "leg-curl": "Seated_Leg_Curl",
    "leg-extension": "Leg_Extensions",
    "db-goblet-squat": "Goblet_Squat",
    "db-rdl": "Stiff-Legged_Dumbbell_Deadlift",
    "barbell-rdl": "Romanian_Deadlift",
    "back-squat": "Barbell_Full_Squat",
    "barbell-hip-thrust": "Barbell_Hip_Thrust",
    "db-bench-press": "Dumbbell_Bench_Press_with_Neutral_Grip",
    "incline-db-press": "Incline_Dumbbell_Press",
    "barbell-bench-press": "Barbell_Bench_Press_-_Medium_Grip",
    "cable-fly": "Cable_Crossover",
    "lat-pulldown": "Close-Grip_Front_Lat_Pulldown",
    "seated-cable-row": "Seated_Cable_Rows",
    "db-row": "One-Arm_Dumbbell_Row",
    "cable-face-pull": "Face_Pull",
    "cable-external-rotation": "External_Rotation_with_Cable",
    "db-lateral-raise": "Side_Lateral_Raise",
    "cable-lateral-raise": "Cable_Seated_Lateral_Raise",
    "db-shoulder-press": "Seated_Dumbbell_Press",
    "db-curl": "Dumbbell_Bicep_Curl",
    "cable-pushdown": "Triceps_Pushdown_-_Rope_Attachment",
    "pallof-press": "Pallof_Press",
    "trx-row": "Suspended_Row",
    "db-farmer-carry": "Farmers_Walk",
    "chest-supported-row": "Lying_T-Bar_Row",
    "reverse-fly-machine": "Reverse_Machine_Flyes",
    "back-extension-45": "Hyperextensions_Back_Extensions",
    "sled-push": "Sled_Push",
    "leg-press": "Leg_Press",
    "leg-press-calf": "Calf_Press_On_The_Leg_Press_Machine",
    "chest-press-machine": "Leverage_Chest_Press",
    "pec-deck-fly": "Butterfly",
    "decline-press-machine": "Leverage_Decline_Chest_Press",
    "machine-calf-raise": "Seated_Calf_Raise",
    "hack-squat-machine": "Hack_Squat",
    "stair-climber": "Step_Mill",
    "lying-leg-curl": "Lying_Leg_Curls",
    "reverse-barbell-curl": "Reverse_Barbell_Curl",
    "front-squat": "Front_Barbell_Squat",
    "sissy-squat": "Weighted_Sissy_Squat",
    "barbell-row": "Bent_Over_Barbell_Row",
    "db-bulgarian-split-squat": "Split_Squat_with_Dumbbells",
}
# Machines a reconnaitre pour les EVITER (epaule fragile)
AVOID = {
    "avoid-shoulder-press": "Machine_Shoulder_Military_Press",
    "avoid-dip": "Dip_Machine",
    "avoid-pullover": "Straight-Arm_Dumbbell_Pullover",
    "avoid-behind-neck": "Wide-Grip_Pulldown_Behind_The_Neck",
}

W, H = 400, 267


def fetch(url):
    with urllib.request.urlopen(url, timeout=30) as r:
        return Image.open(io.BytesIO(r.read())).convert("RGB")


def fit(im):
    # recadrage centre au ratio 400x267
    r = W / H
    w, h = im.size
    if w / h > r:
        nw = int(h * r); im = im.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
    else:
        nh = int(w / r); im = im.crop((0, (h - nh) // 2, w, (h - nh) // 2 + nh))
    return im.resize((W, H), Image.LANCZOS)


def build(mapping, outdir):
    for key, fid in mapping.items():
        frames = [fit(fetch(BASE + fid + "/" + str(i) + ".jpg")) for i in (0, 1)]
        frames[0].save(outdir + "/" + key + ".webp", save_all=True, append_images=frames[1:],
                       duration=900, loop=0, quality=70, method=6)
        print("ok", key, "<-", fid)


# ids en option apres les 2 dossiers : ne refait que ceux-la (les autres webp restent intacts)
if __name__ == "__main__":
    only = set(sys.argv[3:])
    pick = lambda m: {k: v for k, v in m.items() if not only or k in only}
    build(pick(EXO), sys.argv[1])
    build(pick(AVOID), sys.argv[2])
