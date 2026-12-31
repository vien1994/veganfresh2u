#!/usr/bin/env python3
"""Builds assets/db/foods.db from USDA National Nutrient Database, Standard Reference 28.

Usage: python3 scripts/build-foods-db.py <dir with ABBREV.txt and FOOD_DES.txt>
The two files are also in the npm package `fda-nutrient-database` under data/.

NUTRIENTS order must match NUTRIENT_KEYS in src/domain/nutrients.ts (a unit test checks this).
Blank USDA values stay null: "not measured" is not the same as zero.
"""
import json, os, re, sqlite3, sys

# key -> column index in ABBREV.txt (field order: sr28_doc.pdf, Abbreviated file)
NUTRIENTS = [
    ("kcal", 3), ("protein", 4), ("carbs", 7), ("fat", 5), ("fiber", 8), ("sugar", 9),
    ("satFat", 44), ("monoFat", 45), ("polyFat", 46), ("transFat", None), ("cholesterol", 47),
    ("sodium", 15), ("potassium", 14), ("calcium", 10), ("iron", 11), ("magnesium", 12),
    ("phosphorus", 13), ("zinc", 16), ("copper", 17), ("manganese", 18), ("selenium", 19),
    ("vitA", 33), ("vitC", 20), ("vitD", 41), ("vitE", 40), ("vitK", 43),
    ("b1", 21), ("b2", 22), ("b3", 23), ("b5", 24), ("b6", 25), ("folate", 29), ("b12", 31),
    ("choline", 30),
]

# Everyday foods, shown first in search under a plain name.
COMMON = {
    "05064": "Chicken breast, cooked", "05062": "Chicken breast, raw", "05096": "Chicken thigh, skinless, raw",
    "05332": "Ground chicken, raw", "05306": "Ground turkey, cooked", "01123": "Egg, whole", "01124": "Egg white",
    "01125": "Egg yolk", "01129": "Egg, hard-boiled", "01132": "Eggs, scrambled", "01128": "Egg, fried",
    "09040": "Banana", "09003": "Apple", "09200": "Orange", "09316": "Strawberries", "09050": "Blueberries",
    "09037": "Avocado", "09132": "Grapes", "09236": "Peach", "09252": "Pear", "09266": "Pineapple",
    "09326": "Watermelon", "09148": "Kiwi", "09302": "Raspberries", "09111": "Grapefruit",
    "11090": "Broccoli, raw", "11091": "Broccoli, cooked", "11457": "Spinach, raw", "11458": "Spinach, cooked",
    "11124": "Carrots, raw", "11529": "Tomato", "11205": "Cucumber", "11352": "Potato, raw",
    "11674": "Baked potato", "11508": "Sweet potato, baked", "11507": "Sweet potato, raw",
    "11333": "Bell pepper, green", "11821": "Bell pepper, red", "11282": "Onion, raw", "11215": "Garlic",
    "11260": "Mushrooms, white", "11251": "Romaine lettuce", "11233": "Kale, raw", "11135": "Cauliflower, raw",
    "11011": "Asparagus, raw", "11052": "Green beans, raw", "11168": "Corn, cooked", "11304": "Green peas, raw",
    "11212": "Edamame, cooked", "20045": "White rice, cooked", "20037": "Brown rice, cooked",
    "20444": "White rice, dry", "20121": "Pasta, cooked", "20120": "Pasta, dry", "20137": "Quinoa, cooked",
    "20134": "Rice noodles, cooked", "08121": "Oatmeal, cooked", "08120": "Rolled oats, dry",
    "18069": "White bread", "18075": "Whole wheat bread", "18350": "Hamburger bun", "18001": "Bagel, plain",
    "18364": "Flour tortilla", "18449": "Corn tortilla", "01077": "Whole milk", "01079": "2% milk",
    "01082": "1% milk", "01085": "Skim milk", "14091": "Almond milk, unsweetened",
    "01009": "Cheddar cheese", "01028": "Mozzarella, part skim", "01032": "Parmesan, grated", "01017": "Cream cheese",
    "01256": "Greek yogurt, nonfat", "01287": "Greek yogurt, low fat", "01116": "Yogurt, plain whole milk",
    "01015": "Cottage cheese, 2%", "01012": "Cottage cheese, full fat", "01001": "Butter, salted",
    "04053": "Olive oil", "04047": "Coconut oil", "04582": "Canola oil", "04025": "Mayonnaise",
    "12061": "Almonds", "12087": "Cashews, raw", "12155": "Walnuts", "16087": "Peanuts, raw",
    "16098": "Peanut butter", "12006": "Chia seeds", "12220": "Flaxseed", "12036": "Sunflower seeds",
    "15237": "Salmon, cooked", "15236": "Salmon, raw", "15121": "Tuna, canned in water",
    "15151": "Shrimp, cooked", "15149": "Shrimp, raw", "15015": "Cod, raw", "15262": "Tilapia, cooked",
    "23572": "Ground beef 80/20, raw", "23573": "Ground beef 80/20, cooked", "23562": "Ground beef 90/10, raw",
    "23563": "Ground beef 90/10, cooked", "23472": "Ground beef 93/7, raw",
    "13454": "Sirloin steak, cooked", "10061": "Pork tenderloin, cooked", "10862": "Bacon, cooked",
    "07029": "Ham, sliced", "07081": "Turkey breast, deli sliced", "16057": "Chickpeas, cooked",
    "16070": "Lentils, cooked", "16015": "Black beans, cooked", "16043": "Pinto beans, cooked",
    "16028": "Kidney beans, cooked", "16427": "Tofu", "16158": "Hummus", "19296": "Honey", "19335": "Sugar",
    "14209": "Coffee, black", "14210": "Espresso", "14355": "Black tea", "14003": "Beer", "14006": "Light beer",
    "14096": "Red wine", "14106": "White wine", "14066": "Whey protein powder", "19904": "Dark chocolate, 70-85%",
    "19411": "Potato chips", "19034": "Popcorn, air-popped", "21138": "French fries",
    "21299": "Cheese pizza", "11935": "Ketchup", "06164": "Salsa", "06931": "Marinara sauce",
}

# USDA piece weights that the abbreviated file leaves out.
EXTRA_PORTIONS = {"09040": [("1 medium", 118)], "09003": [("1 medium", 182)]}

def rows(path):
    with open(path, encoding="latin-1") as f:
        for line in f:
            yield [c.strip("~").strip() for c in line.rstrip("\r\n").split("^")]

def num(s):
    return float(s) if s not in ("", None) else None

def normalize(s):
    return " " + re.sub(r"[^a-z0-9%/]+", " ", s.lower()).strip() + " "

def main(src):
    out = os.path.join(os.path.dirname(__file__), "..", "assets", "db", "foods.db")
    if os.path.exists(out):
        os.remove(out)
    desc = {r[0]: r for r in rows(os.path.join(src, "FOOD_DES.txt"))}
    db = sqlite3.connect(out)
    db.execute("PRAGMA page_size=4096")
    db.execute("""CREATE TABLE usda_foods(
        id INTEGER PRIMARY KEY, name TEXT NOT NULL, detail TEXT, common INTEGER NOT NULL,
        search TEXT NOT NULL, nutrients TEXT NOT NULL, portions TEXT NOT NULL)""")
    seen = set()
    for r in rows(os.path.join(src, "ABBREV.txt")):
        ndb = r[0]
        long_name, common_name = desc[ndb][2], desc[ndb][4] if len(desc[ndb]) > 4 else ""
        friendly = COMMON.get(ndb)
        seen.add(ndb)
        values = [num(r[i]) if i is not None else None for _, i in NUTRIENTS]
        portions = [{"label": l, "amount": a} for l, a in EXTRA_PORTIONS.get(ndb, [])]
        portions += [{"label": re.sub(r"\s+", " ", r[d]), "amount": num(r[w])} for w, d in ((48, 49), (50, 51))
                     if r[d] and num(r[w]) and "yield from" not in r[d]]
        db.execute("INSERT INTO usda_foods VALUES(?,?,?,?,?,?,?)", (
            int(ndb), friendly or long_name, long_name if friendly else None, 1 if friendly else 0,
            normalize(" ".join([friendly or "", long_name, common_name])),
            json.dumps(values, separators=(",", ":")).replace(".0,", ",").replace(".0]", "]"),
            json.dumps(portions, separators=(",", ":")).replace(".0}", "}")))
    missing = set(COMMON) - seen
    assert not missing, f"unknown NDB numbers: {missing}"
    db.commit(); db.execute("VACUUM"); db.close()
    print(len(seen), "foods,", os.path.getsize(out) // 1024, "KB")

if __name__ == "__main__":
    main(sys.argv[1])
