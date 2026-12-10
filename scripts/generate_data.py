#!/usr/bin/env python3
"""Generate rich synthetic retail catalog, shoppers, reviews, live cart events,
and a 1,000,000-row Apache Iceberg historical POS dataset in Cloud Storage for TrendCart.
"""

from __future__ import annotations

import argparse
import bisect
import datetime as dt
import itertools
import json
import math
import os
import random
import shutil
import tempfile
import time
import uuid
from pathlib import Path

import pyarrow as pa
from google.cloud import storage
from pyiceberg.catalog.sql import SqlCatalog
from pyiceberg.schema import Schema
from pyiceberg.types import (
    BooleanType,
    DateType,
    DoubleType,
    IntegerType,
    LongType,
    NestedField,
    StringType,
)

import sys

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))
from config import GCP_PROJECT_ID as PROJECT_ID, ICEBERG_BUCKET as BUCKET_NAME  # noqa: E402

ICEBERG_PREFIX = "trendcart/historical_pos_orders"
DATA_DIR = Path(__file__).resolve().parent.parent / "data"

RNG = random.Random(42)

# ---------------------------------------------------------------------------
# 1. Hero + Catalog Products (120 distinct, realistic SKUs)
# ---------------------------------------------------------------------------
HERO_PRODUCTS = [
    {
        "product_id": 1,
        "sku_code": "TRL-GTX-400",
        "name": "AeroTrail GTX-400 Stability Trail Runner",
        "brand": "SummitStride",
        "category": "Footwear",
        "subcategory": "Trail Running",
        "price": 145.00,
        "stock_qty": 38,
        "reorder_point": 65,
        "tags": ["waterproof", "flat-feet", "stability", "GTX-400", "gore-tex", "trail"],
        "description": (
            "Lightweight waterproof trail running shoe engineered with dual-density medial post "
            "support for flat feet and overpronation. Features GTX-400 breathable membrane, "
            "Vibram Megagrip 4mm lugs, and rock plate protection for wet alpine singletrack."
        ),
        "specs_text": "SKU TRL-GTX-400 | Weight 272g | Drop 6mm | Arch: Flat Feet Stability | Membrane: GTX-400 Waterproof | Sizes 7-13",
        "image_emoji": "👟",
    },
    {
        "product_id": 2,
        "sku_code": "TRL-WIDE-410",
        "name": "TerraGlide GTX-400 Wide-Toe Stability Runner",
        "brand": "SummitStride",
        "category": "Footwear",
        "subcategory": "Trail Running",
        "price": 149.00,
        "stock_qty": 245,
        "reorder_point": 60,
        "tags": ["waterproof", "flat-feet", "wide-toe", "stability", "GTX-400", "true-to-size"],
        "description": (
            "True-to-size wide-toe-box trail running shoe built for flat feet and long mountain "
            "miles. Shares the same GTX-400 waterproof membrane and arch stability rail as the "
            "AeroTrail but adds 8mm of anatomical forefoot splay to prevent toe blisters."
        ),
        "specs_text": "SKU TRL-WIDE-410 | Weight 278g | Drop 6mm | Fit: True to Size Wide Toe Box | Membrane: GTX-400 Waterproof | Sizes 7-14",
        "image_emoji": "🥾",
    },
    {
        "product_id": 3,
        "sku_code": "BAG-TSA-40L",
        "name": "NomadPack TSA-40L Carry-On Travel Backpack",
        "brand": "AeroCarry",
        "category": "Travel & Carry",
        "subcategory": "Carry-On Backpacks",
        "price": 139.00,
        "stock_qty": 24,
        "reorder_point": 55,
        "tags": ["tsa-approved", "carry-on", "16-inch-laptop", "TSA-40L", "clamshell", "water-resistant"],
        "description": (
            "Airline-compliant 40-liter clamshell carry-on backpack designed for one-bag international "
            "business travel. Includes a TSA lay-flat suspended 16-inch laptop sleeve, hidden passport "
            "vault, lockable YKK AquaGuard zippers, and stowable hip belt."
        ),
        "specs_text": "SKU BAG-TSA-40L | Volume 40L | Dimensions 21x14x8 in (FAA/IATA Carry-On) | Laptop: 16-INCH Padded Sleeve | Fabric: 840D Ballistic Nylon",
        "image_emoji": "🎒",
    },
    {
        "product_id": 4,
        "sku_code": "BAG-TSA-38L",
        "name": "AeroVault TSA-38L Under-Seat Tech Backpack",
        "brand": "AeroCarry",
        "category": "Travel & Carry",
        "subcategory": "Carry-On Backpacks",
        "price": 134.00,
        "stock_qty": 190,
        "reorder_point": 50,
        "tags": ["tsa-approved", "carry-on", "16-inch-laptop", "TSA-38L", "under-seat", "usb-c"],
        "description": (
            "Ultra-organized 38-liter carry-on backpack that fits effortlessly in overhead bins and "
            "under most domestic airplane seats. Features a dedicated 16-inch laptop compartment, "
            "crush-proof sunglasses pocket, and recycled CORDURA eco-shell."
        ),
        "specs_text": "SKU BAG-TSA-38L | Volume 38L | Dimensions 20x13.5x8 in | Laptop: 16-INCH Suspended Sleeve | Weight 1.3kg | Recycled CORDURA",
        "image_emoji": "🧳",
    },
    {
        "product_id": 5,
        "sku_code": "APP-LIN-201",
        "name": "Riviera Breeze 100% Organic Linen Resort Shirt",
        "brand": "Solstice Atelier",
        "category": "Apparel",
        "subcategory": "Resort & Summer",
        "price": 88.00,
        "stock_qty": 175,
        "reorder_point": 40,
        "tags": ["linen", "breathable", "beach-wedding", "summer", "organic", "sustainable"],
        "description": (
            "Featherweight European flax linen button-down tailored for humid coastal climates, "
            "destination beach weddings, and warm-weather dinners. Naturally moisture-wicking, "
            "pre-washed for soft drape, and OEKO-TEX eco-certified."
        ),
        "specs_text": "SKU APP-LIN-201 | Fabric: 100% Belgian Organic Linen 145gsm | Fit: Relaxed Tailored | Care: Machine Wash Cold | Eco-Certified",
        "image_emoji": "👔",
    },
    {
        "product_id": 6,
        "sku_code": "COF-BAR-15",
        "name": "Monolith BAR-15 Manual Lever Espresso Press",
        "brand": "CremaLab",
        "category": "Home & Coffee",
        "subcategory": "Espresso",
        "price": 189.00,
        "stock_qty": 54,
        "reorder_point": 30,
        "tags": ["espresso", "minimalist", "manual", "BAR-15", "coffee", "gift"],
        "description": (
            "Precision-machined matte black lever espresso maker delivering authentic 9-to-15 bar "
            "extraction without electricity. Crafted for minimalist morning coffee rituals with "
            "a 58mm bottomless portafilter and integrated pressure gauge."
        ),
        "specs_text": "SKU COF-BAR-15 | Pressure: 9-15 BAR | Portafilter: 58mm Stainless Steel | Capacity: 18g Dose | Material: Anodized Aluminum",
        "image_emoji": "☕",
    },
    {
        "product_id": 7,
        "sku_code": "COF-POUR-90",
        "name": "Kuro Stovetop Gooseneck Pour-Over Kit",
        "brand": "CremaLab",
        "category": "Home & Coffee",
        "subcategory": "Pour-Over",
        "price": 118.00,
        "stock_qty": 210,
        "reorder_point": 45,
        "tags": ["pour-over", "minimalist", "coffee", "kettle", "gift", "durable"],
        "description": (
            "Zero-gasket Japanese-inspired matte black gooseneck kettle paired with a double-wall "
            "borosilicate dripper and precision flow restrictor. Built for ultra-reliable daily "
            "manual brewing with a lifetime weld warranty."
        ),
        "specs_text": "SKU COF-POUR-90 | Volume: 900ml | Precision Thermometer Lid | Induction & Gas Compatible | Material: 304 Stainless Steel",
        "image_emoji": "🫖",
    },
    {
        "product_id": 8,
        "sku_code": "TCH-IPX7-20",
        "name": "PulseWave IPX7 Solar Trail Bluetooth Speaker",
        "brand": "TrailVolt",
        "category": "Outdoor Tech",
        "subcategory": "Audio",
        "price": 79.00,
        "stock_qty": 31,
        "reorder_point": 50,
        "tags": ["ipx7", "waterproof", "solar", "camping", "carry-on-safe", "outdoor"],
        "description": (
            "Rugged floating waterproof Bluetooth speaker rated IPX7 with an integrated monocrystalline "
            "solar charging top panel and carabiner clip. Delivers 24 hours of crisp acoustic sound "
            "for backcountry camping, kayaking, and beach days."
        ),
        "specs_text": "SKU TCH-IPX7-20 | Waterproof: IPX7 Submersible | Battery: 24h + Solar Trickle | Weight: 310g | USB-C Fast Charge",
        "image_emoji": "🔊",
    },
    {
        "product_id": 9,
        "sku_code": "APP-MRN-250",
        "name": "AlpineCore MERINO-250 Thermal Base Layer",
        "brand": "NordicPeak",
        "category": "Apparel",
        "subcategory": "Cold Weather",
        "price": 112.00,
        "stock_qty": 128,
        "reorder_point": 40,
        "tags": ["merino", "MERINO-250", "winter", "hiking", "odor-resistant", "sustainable"],
        "description": (
            "Ultra-soft 17.5-micron ZQ-certified New Zealand merino wool half-zip base layer built "
            "for sub-zero winter hiking, backcountry skiing, and multi-day cold-weather travel. "
            "Naturally regulates body temperature and resists odor for days."
        ),
        "specs_text": "SKU APP-MRN-250 | Weight: 250gsm 100% ZQ Merino Wool | Flatlock Anti-Chafe Seams | Rating: -15C to 5C",
        "image_emoji": "🧥",
    },
    {
        "product_id": 10,
        "sku_code": "APP-SPF-50",
        "name": "CoastLine SPF50 Ultralight Sun Hoodie",
        "brand": "Solstice Atelier",
        "category": "Apparel",
        "subcategory": "Resort & Summer",
        "price": 68.00,
        "stock_qty": 160,
        "reorder_point": 35,
        "tags": ["SPF50", "uv-protection", "breathable", "hiking", "beach", "carry-on"],
        "description": (
            "Featherlight UPF 50+ sun protection hoodie spun from recycled ocean-bound yarns. "
            "Dries in 15 minutes, packs into its own chest pocket, and keeps hikers and paddlers "
            "cool under intense equatorial sun."
        ),
        "specs_text": "SKU APP-SPF-50 | UV Rating: UPF/SPF50+ | Weight: 135g | Recycled Polyester | Packable Chest Pocket",
        "image_emoji": "👕",
    },
    {
        "product_id": 11,
        "sku_code": "BAG-ROL-35L",
        "name": "JetFrame Polycarbonate Carry-On Spinner 35L",
        "brand": "AeroCarry",
        "category": "Travel & Carry",
        "subcategory": "Rolling Luggage",
        "price": 215.00,
        "stock_qty": 88,
        "reorder_point": 30,
        "tags": ["tsa-approved", "carry-on", "spinner", "hard-shell", "business"],
        "description": (
            "Aerospace-grade Makrolon polycarbonate carry-on roller with whisper-quiet Hinomoto "
            "360-degree wheels, built-in TSA combination lock, and quick-access front 16-inch "
            "laptop sleeve for frictionless airport security lines."
        ),
        "specs_text": "SKU BAG-ROL-35L | Volume 35L | TSA007 Integrated Lock | Front 16-INCH Laptop Pocket | Weight 2.9kg",
        "image_emoji": "🧳",
    },
    {
        "product_id": 12,
        "sku_code": "TCH-GPS-900",
        "name": "SummitPulse GPS-900 Solar Multisport Watch",
        "brand": "TrailVolt",
        "category": "Outdoor Tech",
        "subcategory": "Wearables",
        "price": 329.00,
        "stock_qty": 46,
        "reorder_point": 25,
        "tags": ["gps", "GPS-900", "solar", "trail", "waterproof", "sapphire"],
        "description": (
            "Dual-band satellite trail watch with offline topographic contour maps, sapphire crystal "
            "solar lens, 60-hour GPS battery life, and optical heart-rate variability tracking for "
            "ultramarathon runners and backcountry explorers."
        ),
        "specs_text": "SKU TCH-GPS-900 | Water Rating: 10 ATM / IPX8 | Dual-Band GNSS | Battery: 60h GPS / 28d Smartwatch | Titanium Bezel",
        "image_emoji": "⌚",
    },
]

# Templates to generate 108 additional diverse, authentic catalog products (total 120 SKUs)
CATEGORY_TEMPLATES = {
    "Footwear": {
        "brands": ["SummitStride", "VeloRun", "NordicPeak", "CoastCraft"],
        "subcategories": ["Trail Running", "Road Running", "Hiking Boots", "Urban Sneakers", "Recovery Sandals"],
        "emoji": "👟",
        "prefix": "FTW",
        "adjectives": ["CloudForm", "RidgeGrip", "Stratos", "PebbleFlex", "AlpineLock", "Velocity", "Canyon", "BreezeStep"],
        "nouns": ["Trail Shoe", "Marathon Trainer", "Waterproof Hiker", "Knit Sneaker", "Stability Runner", "Recovery Slide"],
        "codes": ["GTX-200", "GTX-300", "EVA-90", "VIB-5M", "ARCH-PRO", "ZERO-DROP"],
        "price_range": (65, 220),
        "desc_pool": [
            "Responsive nitrogen-infused midsole engineered for all-day cushioning and energized toe-off on mixed pavement and gravel.",
            "Breathable engineered mesh upper with anatomical heel counter and anti-microbial cork footbed for long-distance comfort.",
            "Abrasion-resistant ripstop upper paired with multi-directional lugged rubber outsole for reliable wet-rock traction.",
            "Lightweight zero-drop minimalist shoe promoting natural foot strike with protective forefoot rock shield.",
        ],
    },
    "Travel & Carry": {
        "brands": ["AeroCarry", "NomadCraft", "Wayfarer", "UrbanPack"],
        "subcategories": ["Carry-On Backpacks", "Tech Organizers", "Packing Cubes", "Weekender Duffels", "Slings"],
        "emoji": "🎒",
        "prefix": "TRV",
        "adjectives": ["Transit", "Metro", "Voyager", "Apex", "Stealth", "Feather", "Modular", "Cabin"],
        "nouns": ["Daypack 24L", "Compression Cube Set", "Tech Pouch", "Weekender Duffel 45L", "Crossbody Sling 6L", "Laptop Brief 16-INCH"],
        "codes": ["TSA-24L", "TSA-30L", "RFID-PRO", "CORDURA-500", "16-INCH", "YKK-AQ"],
        "price_range": (34, 245),
        "desc_pool": [
            "Weatherproof recycled ballistic nylon organizer engineered to keep chargers, passports, and adapters tangle-free through airport security.",
            "Streamlined cabin-approved travel bag with luggage pass-through strap, magnetic sternum buckle, and dedicated 16-inch laptop vault.",
            "Ultra-compressible ripstop nylon packing cubes that save 40% suitcase volume while separating clean and worn apparel.",
            "Convertible business-to-weekend duffel with ventilated shoe compartment and spill-proof toiletry pocket.",
        ],
    },
    "Apparel": {
        "brands": ["Solstice Atelier", "NordicPeak", "EcoThread", "VeloRun"],
        "subcategories": ["Resort & Summer", "Cold Weather", "Rain Shells", "Activewear", "Travel Pants"],
        "emoji": "🧥",
        "prefix": "APP",
        "adjectives": ["Breeze", "Glacier", "Tropic", "StormShield", "Nimbus", "Kinetic", "Terracotta", "Horizon"],
        "nouns": ["Linen Trouser", "3-Layer Rain Jacket", "Packable Down Vest", "Merino Travel Tee", "Stretch Chino", "UPF Resort Dress"],
        "codes": ["MERINO-150", "SPF50", "3L-SHELL", "LINEN-140", "DWR-ECO", "4WAY-ST"],
        "price_range": (48, 285),
        "desc_pool": [
            "Wrinkle-resistant four-way stretch travel garment that transitions effortlessly from red-eye flights to client dinners.",
            "Seam-taped breathable waterproof outer shell built for sudden mountain squalls, packing down to the size of an apple.",
            "Organically grown breathable linen and Tencel blend crafted for coastal weddings, summer getaways, and tropical heat.",
            "Thermoregulating merino-blend knit offering ultralight warmth without bulk for cold-weather trekking and alpine travel.",
        ],
    },
    "Outdoor Tech": {
        "brands": ["TrailVolt", "LumenPeak", "GeoPulse", "CampCraft"],
        "subcategories": ["Power & Solar", "Lighting", "Audio", "Navigation", "Hydration Tech"],
        "emoji": "🔋",
        "prefix": "TCH",
        "adjectives": ["SolarCore", "Beacon", "Hydro", "Volt", "Astra", "Signal", "Pulse", "Titan"],
        "nouns": ["20000mAh Power Bank", "Rechargeable Headlamp", "UV Water Purifier Cap", "Foldable Solar Panel", "Satellite Beacon", "Camping Lantern"],
        "codes": ["IPX7", "IP68", "USB-C-100W", "LUMEN-800", "TSA-SAFE", "LI-99WH"],
        "price_range": (39, 299),
        "desc_pool": [
            "Airline carry-on compliant 99Wh rugged power bank with 100W USB-C Power Delivery capable of fast-charging laptops in the field.",
            "Dustproof and submersible IP68 outdoor gadget engineered to withstand freezing temperatures, drops, and heavy monsoon rain.",
            "Featherweight rechargeable LED lighting system with red night-vision mode and 70-hour eco runtime for overnight treks.",
            "Portable solar energy companion with high-efficiency monocrystalline cells and smart trickle protection for off-grid adventures.",
        ],
    },
    "Home & Coffee": {
        "brands": ["CremaLab", "Kanso Home", "BrewCraft", "Atelier Stone"],
        "subcategories": ["Espresso", "Pour-Over", "Grinders", "Drinkware", "Kitchen Scales"],
        "emoji": "☕",
        "prefix": "HOM",
        "adjectives": ["Kanso", "Aura", "Obsidian", "Nord", "Vela", "Artisan", "Precision", "Roast"],
        "nouns": ["Burr Coffee Grinder", "0.1g Espresso Scale", "Ceramic Travel Tumbler", "Double-Wall Carafe", "Cold Brew Tower", "Matcha Whisk Set"],
        "codes": ["BAR-9", "BURR-48MM", "SCALE-01G", "CERAM-12", "STEEL-304", "TEMP-PID"],
        "price_range": (28, 260),
        "desc_pool": [
            "Minimalist countertop coffee instrument machined from anodized aluminum and Japanese steel for uniform particle size and balanced sweetness.",
            "Precision 0.1-gram rechargeable brewing scale with built-in auto-tare flow-rate timer and waterproof silicone thermal pad.",
            "Ceramic-lined vacuum-insulated travel tumbler that eliminates metallic aftertaste and keeps pour-over hot for 8 hours.",
            "Thoughtfully crafted daily ritual gift packaged in plastic-free recycled kraft boxing for specialty coffee enthusiasts.",
        ],
    },
}


def build_products() -> list[dict]:
    products = list(HERO_PRODUCTS)
    pid = len(products) + 1
    for cat, cfg in CATEGORY_TEMPLATES.items():
        for i in range(22):  # 5 * 22 = 110 -> total 122 products
            adj = cfg["adjectives"][i % len(cfg["adjectives"])]
            noun = cfg["nouns"][(i // len(cfg["adjectives"]) + i) % len(cfg["nouns"])]
            code = cfg["codes"][i % len(cfg["codes"])]
            brand = cfg["brands"][i % len(cfg["brands"])]
            subcat = cfg["subcategories"][i % len(cfg["subcategories"])]
            sku = f"{cfg['prefix']}-{code}-{pid:03d}"
            low, high = cfg["price_range"]
            price = round(RNG.uniform(low, high), 2)
            # Keep realistic stock levels (a couple near reorder point, most healthy)
            stock_qty = RNG.randint(18, 280)
            reorder_point = RNG.randint(25, 65)
            base_desc = cfg["desc_pool"][i % len(cfg["desc_pool"])]
            name = f"{adj} {code} {noun}"
            description = f"{brand} {name}: {base_desc}"
            specs_text = (
                f"SKU {sku} | Brand: {brand} | Category: {cat} / {subcat} | "
                f"Spec Code: {code} | Price: ${price:.2f}"
            )
            tags = [cat.lower().split()[0], subcat.lower().replace(" ", "-"), code.lower(), brand.lower().replace(" ", "-")]
            products.append(
                {
                    "product_id": pid,
                    "sku_code": sku,
                    "name": name,
                    "brand": brand,
                    "category": cat,
                    "subcategory": subcat,
                    "price": price,
                    "stock_qty": stock_qty,
                    "reorder_point": reorder_point,
                    "tags": tags,
                    "description": description,
                    "specs_text": specs_text,
                    "image_emoji": cfg["emoji"],
                }
            )
            pid += 1

    for p in products:
        p["search_text"] = (
            f"{p['sku_code']} {p['name']} {p['brand']} {p['category']} {p['subcategory']} "
            f"{' '.join(p['tags'])} {p['description']} {p['specs_text']}"
        )
    return products


# ---------------------------------------------------------------------------
# 2. Shoppers (24 personas; top 4 are featured demo personas)
# ---------------------------------------------------------------------------
def build_shoppers() -> list[dict]:
    featured = [
        {
            "shopper_id": 1,
            "name": "Maya Lin",
            "email": "maya.lin@example.com",
            "tier": "Platinum",
            "preferred_size": "US 9.5 Wide",
            "persona_summary": "Ultramarathon trail runner who prioritizes waterproof GTX stability shoes for flat feet and rugged outdoor tech.",
            "affinity_categories": ["Footwear", "Outdoor Tech"],
        },
        {
            "shopper_id": 2,
            "name": "Devon Patel",
            "email": "devon.patel@example.com",
            "tier": "Gold",
            "preferred_size": "L / 16-inch",
            "persona_summary": "Weekly international consultant obsessed with TSA carry-on backpacks, 16-inch laptop sleeves, and wrinkle-free travel gear.",
            "affinity_categories": ["Travel & Carry", "Outdoor Tech"],
        },
        {
            "shopper_id": 3,
            "name": "Sofia Reyes",
            "email": "sofia.reyes@example.com",
            "tier": "Platinum",
            "preferred_size": "S / Organic",
            "persona_summary": "Coastal resort stylist seeking breathable organic linen, UPF sun wear, and sustainable eco-certified apparel.",
            "affinity_categories": ["Apparel", "Travel & Carry"],
        },
        {
            "shopper_id": 4,
            "name": "Liam O'Connor",
            "email": "liam.oconnor@example.com",
            "tier": "Gold",
            "preferred_size": "Standard",
            "persona_summary": "Specialty coffee purist and minimalist home designer looking for manual espresso gear, precision scales, and ceramic drinkware.",
            "affinity_categories": ["Home & Coffee", "Apparel"],
        },
    ]
    extra_names = [
        "Aisha Khan", "Marcus Chen", "Elena Petrova", "Noah Williams", "Priya Nair",
        "Lucas Morales", "Chloe Kim", "Ethan Brooks", "Zara Al-Mansoor", "Owen Takahashi",
        "Hannah Silva", "Daniel Okafor", "Mei-Ling Wu", "Caleb Foster", "Isabella Rossi",
        "Arjun Mehta", "Freya Lindqvist", "Mateo Vargas", "Nadia Benali", "Samir Gupta",
    ]
    cats = list(CATEGORY_TEMPLATES.keys())
    tiers = ["Silver", "Gold", "Platinum"]
    shoppers = list(featured)
    for idx, name in enumerate(extra_names, start=5):
        c1 = cats[idx % len(cats)]
        c2 = cats[(idx + 2) % len(cats)]
        shoppers.append(
            {
                "shopper_id": idx,
                "name": name,
                "email": name.lower().replace(" ", ".").replace("'", "") + "@example.com",
                "tier": tiers[idx % len(tiers)],
                "preferred_size": RNG.choice(["S", "M", "L", "US 10", "US 8.5"]),
                "persona_summary": f"Regular TrendCart member shopping primarily across {c1} and {c2}.",
                "affinity_categories": [c1, c2],
            }
        )
    return shoppers


# ---------------------------------------------------------------------------
# 3. Live Customer Reviews (~220 rows, with rich hero-SKU stories!)
# ---------------------------------------------------------------------------
HERO_REVIEWS = [
    # Product 1: AeroTrail GTX-400 — LOVED for waterproofing/flat feet, BUT strong sizing defect ("runs half a size small")!
    (1, 5, 4, "Incredible arch support for my flat feet and totally waterproof through creek crossings, BUT order half a size up! My usual 10 felt cramped in the toe box on descents."),
    (1, 6, 3, "Great grip on wet mud and Gore-Tex keeps socks bone dry. Docked two stars because it definitely runs 0.5 size small—pinched my pinky toe after mile 4. Returned for a 10.5."),
    (1, 7, 2, "Sizing is way off on the TRL-GTX-400! Narrow forefoot bruised my big toenail on a 10K trail run. Loved the stability cushion though, swapping to the Wide-Toe 410 model."),
    (1, 8, 4, "Best stability trail shoe I have owned for overpronation, just be warned it runs small. Once I exchanged for a half size larger it felt like a dream."),
    (1, 9, 3, "Waterproofing is 10/10 in Pacific Northwest rain, however the toe box runs tight and half a size short. Definitely size up."),
    (1, 10, 5, "Read reviews and sized up by half a size—perfect fit! Rock plate saved my feet on jagged granite trails."),
    (1, 11, 2, "Had to return immediately—labeled US 9 fits like an 8.5. Disappointing quality control on sizing even though materials feel premium."),
    (1, 12, 4, "Superb wet-rock Vibram traction and medial arch support, just runs narrow and half a size small."),

    # Product 2: TerraGlide GTX-400 Wide-Toe — Ideal substitute! True-to-size, glowing reviews!
    (2, 1, 5, "Finally a waterproof GTX-400 stability trail shoe that fits TRUE TO SIZE! The wide toe box eliminated every blister I got from the AeroTrail."),
    (2, 13, 5, "Switched from TRL-GTX-400 to this Wide-Toe 410 and it is night and day. Exact same grip and flat-foot arch support with zero toe pinching."),
    (2, 14, 5, "Ran a muddy 30K in pouring rain—feet stayed dry and comfortable the whole way. Fit is spot-on true to size."),
    (2, 15, 4, "Slightly heavier by 6 grams than AeroTrail, totally worth it for the roomy forefoot and rock-solid stability."),

    # Product 3: NomadPack TSA-40L — Viral hit, ultra-positive, minor note on tight water bottle pocket
    (3, 2, 5, "Took the TSA-40L on a 10-day Tokyo & Singapore trip with zero checked bags. My 16-inch MacBook Pro glides right through airport security in the lay-flat sleeve!"),
    (3, 16, 5, "Best carry-on backpack on the market under $150. Clamshell opening packs like a suitcase and fits Delta and United overhead bins effortlessly."),
    (3, 17, 5, "Saw this go viral on TikTok and honestly it lives up to the hype. AquaGuard zippers survived a monsoon dash to the terminal."),
    (3, 18, 4, "Phenomenal organization and super comfortable harness for 12kg loads. Only minor gripe: external water bottle pocket is tight when the main bay is stuffed full."),
    (3, 19, 5, "Hidden passport pocket and padded 16-inch laptop compartment make weekly flights painless. Ordering a second one for my partner before it sells out!"),

    # Product 4: AeroVault TSA-38L — Strong in-stock substitute
    (4, 20, 5, "Fits right under the airplane seat in front of me AND holds my 16-inch laptop safely. Recycled CORDURA fabric looks sleek in client meetings."),
    (4, 21, 5, "Grabbed the TSA-38L when the 40L was low stock and actually prefer the slimmer profile. Crush-proof sunglasses pocket is genius."),
    (4, 22, 4, "Super durable carry-on pack with smooth zippers. True carry-on compliance even on strict European budget airlines."),

    # Product 5: Riviera Breeze Linen Shirt
    (5, 3, 5, "Wore this to an outdoor beach wedding in Bali—stayed cool and crisp even at 90% humidity. Organic linen drape looks effortlessly tailored."),
    (5, 23, 5, "Soft right out of the box with zero scratchiness. True to size and packs neatly for tropical vacations."),
    (5, 24, 4, "Gorgeous breathable summer shirt. Wrinkles slightly as real flax linen does, steams out in 30 seconds."),

    # Product 6: Monolith BAR-15 Espresso Press — Planted defect ("silicone gasket leaks")!
    (6, 4, 2, "Pulled gorgeous syrupy shots for the first 10 days, then the silicone piston gasket started leaking hot water around the chamber at 9 bar!"),
    (6, 15, 1, "Dangerous hot-water spray from the brew cylinder! The silicone gasket deformed after two weeks of daily use. Returning for a refund."),
    (6, 16, 2, "Beautiful minimalist matte black design, but the O-ring gasket loses seal above 8 bar and drips onto the counter. Needs a redesigned Viton seal."),
    (6, 17, 3, "Tastes like cafe-grade espresso when it seals, unfortunately my unit started leaking from the silicone piston gasket on week three."),
    (6, 18, 5, "Love the ritual and thick crema—no leaks on mine yet, though I keep pressure around 8 bar just in case."),
    (6, 19, 2, "Returned after 12 days—silicone gasket tore when cleaning. CremaLab really needs to fix this part."),

    # Product 7: Kuro Pour-Over Kit — Rock-solid substitute
    (7, 4, 5, "Zero gaskets to fail, silky laminar pour control, and the matte black stainless steel looks museum-worthy on my kitchen counter."),
    (7, 20, 5, "Best minimalist coffee gift I have ever given. Heats fast on induction and pours with surgical precision."),

    # Product 8: PulseWave IPX7 Solar Speaker
    (8, 1, 5, "Dropped it straight into a kayak rapid—floated right back up without skipping a beat! IPX7 rating is legit and solar panel kept it topped up all weekend."),
    (8, 21, 5, "Punchy bass for a 310g speaker and TSA carry-on safe battery. Clipped to my pack for a 3-day camp trip."),
    (8, 22, 4, "Great rugged outdoor speaker. Solar charging is more of a daytime trickle boost than a full charge, USB-C tops it up fast."),

    # Product 9: AlpineCore MERINO-250
    (9, 1, 5, "Wore this MERINO-250 base layer four straight days on a snowy winter hike in Hokkaido—warm, breathable, and zero odor."),
    (9, 23, 5, "Buttery soft against the skin with zero itch. Worth every penny for cold-weather trekking."),
]

GENERIC_POS = [
    "Exceeded expectations—build quality feels solid and arrived two days early.",
    "Exactly as described in the specs. Comfortable, thoughtfully designed, and great value for the price.",
    "Been using this daily for a month with zero signs of wear. Highly recommend!",
    "Clean minimalist aesthetic and performs reliably under heavy use. Would buy again.",
    "Super lightweight and well-crafted—easily my favorite purchase this season.",
]
GENERIC_NEU = [
    "Decent everyday product for the price, though packaging could be improved.",
    "Works fine as advertised, nothing mind-blowing but gets the job done reliably.",
    "Good quality overall; shipping took a couple extra days than estimated.",
]
GENERIC_NEG = [
    "Slightly snugger fit than expected—consider sizing up if you are between sizes.",
    "Stitching on the side pocket came loose after a few trips. Customer support replaced it quickly.",
    "A bit pricier than alternatives, and the zipper feels stiff out of the box.",
]


def build_reviews(products: list[dict], shoppers: list[dict]) -> list[dict]:
    reviews = []
    rid = 1
    now = dt.datetime(2026, 12, 9, 15, 0, 0)
    for pid, sid, rating, text in HERO_REVIEWS:
        created = now - dt.timedelta(days=RNG.randint(1, 25), hours=RNG.randint(0, 23))
        reviews.append(
            {
                "review_id": rid,
                "product_id": pid,
                "shopper_id": sid,
                "rating": rating,
                "review_text": text,
                "created_at": created.isoformat(),
            }
        )
        rid += 1

    # Add 2-3 reviews across ~70 other products for rich SQL batch analytics
    for p in products[12:82]:
        for _ in range(RNG.randint(2, 3)):
            roll = RNG.random()
            if roll < 0.65:
                rating = RNG.choice([4, 5])
                txt = f"{p['name']}: {RNG.choice(GENERIC_POS)}"
            elif roll < 0.85:
                rating = 3
                txt = f"{p['name']}: {RNG.choice(GENERIC_NEU)}"
            else:
                rating = RNG.choice([1, 2])
                txt = f"{p['name']}: {RNG.choice(GENERIC_NEG)}"
            created = now - dt.timedelta(days=RNG.randint(1, 45), hours=RNG.randint(0, 23))
            reviews.append(
                {
                    "review_id": rid,
                    "product_id": p["product_id"],
                    "shopper_id": RNG.randint(1, len(shoppers)),
                    "rating": rating,
                    "review_text": txt,
                    "created_at": created.isoformat(),
                }
            )
            rid += 1
    return reviews


# ---------------------------------------------------------------------------
# 4. Live Cart / Operational Events (Today: 2026-12-09 in AlloyDB Express!)
# ---------------------------------------------------------------------------
def build_live_cart_events(products: list[dict], shoppers: list[dict]) -> list[dict]:
    events = []
    eid = 1
    prod_map = {p["product_id"]: p for p in products}
    base_ts = dt.datetime(2026, 12, 9, 6, 0, 0)

    # Plant strong live velocity on Hero SKUs 1 (AeroTrail GTX-400), 3 (NomadPack TSA-40L), 8 (PulseWave IPX7)
    surge_counts = {1: 28, 3: 34, 8: 22, 2: 14, 4: 16, 5: 12, 6: 9, 7: 11, 9: 10}
    for pid, count in surge_counts.items():
        p = prod_map[pid]
        for _ in range(count):
            qty = RNG.choices([1, 2], weights=[82, 18])[0]
            ts = base_ts + dt.timedelta(minutes=RNG.randint(0, 620))
            events.append(
                {
                    "event_id": eid,
                    "product_id": pid,
                    "shopper_id": RNG.randint(1, len(shoppers)),
                    "qty": qty,
                    "unit_price": p["price"],
                    "event_type": RNG.choices(["checkout", "add_to_cart"], weights=[75, 25])[0],
                    "event_ts": ts.isoformat(),
                }
            )
            eid += 1

    # Background live activity across catalog
    for _ in range(90):
        p = RNG.choice(products)
        ts = base_ts + dt.timedelta(minutes=RNG.randint(0, 620))
        events.append(
            {
                "event_id": eid,
                "product_id": p["product_id"],
                "shopper_id": RNG.randint(1, len(shoppers)),
                "qty": 1,
                "unit_price": p["price"],
                "event_type": RNG.choices(["checkout", "add_to_cart"], weights=[68, 32])[0],
                "event_ts": ts.isoformat(),
            }
        )
        eid += 1
    return events


# ---------------------------------------------------------------------------
# 5. Historical POS Orders -> 1,000,000-row Apache Iceberg Table in GCS!
# ---------------------------------------------------------------------------
def build_and_upload_iceberg(
    products: list[dict], shoppers: list[dict], n_rows: int = 1_000_000
) -> dict:
    """Create a clean append-only Parquet Iceberg v2 table (no delete files)
    using PyIceberg, then upload data/, metadata/, and version-hint.text to GCS.
    Streams 100,000-row chunks directly to GCS so RAM stays tiny and generation
    finishes in seconds.
    """
    t0 = time.perf_counter()
    prod_map = {p["product_id"]: p for p in products}
    start_date = dt.date(2025, 6, 1)
    end_date = dt.date(2026, 12, 8)  # Up to yesterday! Today lives in AlloyDB Express!
    total_days = (end_date - start_date).days + 1
    date_lookup = [start_date + dt.timedelta(days=d) for d in range(total_days)]
    is_holiday = [d.month in (11, 12) for d in date_lookup]
    surge_start_idx = (dt.date(2026, 10, 15) - start_date).days
    gasket_start_idx = (dt.date(2026, 9, 1) - start_date).days

    # Build weighted product distribution so hero SKUs have rich daily time-series for forecasting!
    prod_ids = [p["product_id"] for p in products]
    weights = []
    for p in products:
        pid = p["product_id"]
        if pid in (1, 3):
            weights.append(16.0)
        elif pid in (2, 4, 5, 6, 7, 8, 9, 10):
            weights.append(8.0)
        else:
            weights.append(1.2)
    cum_weights = list(itertools.accumulate(weights))
    total_w = cum_weights[-1]

    # Pre-group products by category & price/category lookup tables for fast inner loop
    cat_to_pids: dict[str, list[int]] = {}
    cat_to_hero_pids: dict[str, list[int]] = {}
    for p in products:
        cat_to_pids.setdefault(p["category"], []).append(p["product_id"])
        if p["product_id"] <= 12:
            cat_to_hero_pids.setdefault(p["category"], []).append(p["product_id"])

    shopper_affs = [s["affinity_categories"] for s in shoppers]
    n_shoppers = len(shoppers)
    prod_price = {pid: float(p["price"]) for pid, p in prod_map.items()}
    prod_cat = {pid: p["category"] for pid, p in prod_map.items()}

    arrow_schema = pa.schema(
        [
            pa.field("order_id", pa.int64(), nullable=False),
            pa.field("order_date", pa.date32(), nullable=False),
            pa.field("shopper_id", pa.int32(), nullable=False),
            pa.field("product_id", pa.int32(), nullable=False),
            pa.field("category", pa.string(), nullable=False),
            pa.field("quantity", pa.int32(), nullable=False),
            pa.field("unit_price", pa.float64(), nullable=False),
            pa.field("total_amount", pa.float64(), nullable=False),
            pa.field("is_returned", pa.bool_(), nullable=False),
            pa.field("return_reason", pa.string(), nullable=False),
            pa.field("channel", pa.string(), nullable=False),
        ]
    )

    # Write clean Iceberg table directly to GCS using PyIceberg + PyArrow GCS FileIO!
    gcs_table_uri = f"gs://{BUCKET_NAME}/{ICEBERG_PREFIX}"
    gcs_client = storage.Client(project=PROJECT_ID)
    bucket = gcs_client.bucket(BUCKET_NAME)

    # Clean any previous run under prefix
    existing_blobs = list(bucket.list_blobs(prefix=f"{ICEBERG_PREFIX}/"))
    if existing_blobs:
        print(f"Cleaning {len(existing_blobs)} old objects under gs://{BUCKET_NAME}/{ICEBERG_PREFIX}/ ...")
        for b in existing_blobs:
            b.delete()

    rng_random = RNG.random
    rng_randint = RNG.randint
    bisect_left = bisect.bisect_left
    healthy_reasons = ("Changed Mind", "Shipping Delay", "Gift Exchange")
    other_reasons = ("Changed Mind", "Sizing Issue", "Shipping Delay", "Not As Expected")

    with tempfile.TemporaryDirectory(prefix="trendcart_iceberg_") as tmpdir:
        catalog_db = os.path.join(tmpdir, "catalog.db")
        catalog = SqlCatalog(
            "trendcart_catalog",
            **{
                "uri": f"sqlite:///{catalog_db}",
                "warehouse": f"gs://{BUCKET_NAME}/trendcart",
                "py-io-impl": "pyiceberg.io.pyarrow.PyArrowFileIO",
            },
        )
        catalog.create_namespace("default")

        iceberg_schema = Schema(
            NestedField(1, "order_id", LongType(), required=True),
            NestedField(2, "order_date", DateType(), required=True),
            NestedField(3, "shopper_id", IntegerType(), required=True),
            NestedField(4, "product_id", IntegerType(), required=True),
            NestedField(5, "category", StringType(), required=True),
            NestedField(6, "quantity", IntegerType(), required=True),
            NestedField(7, "unit_price", DoubleType(), required=True),
            NestedField(8, "total_amount", DoubleType(), required=True),
            NestedField(9, "is_returned", BooleanType(), required=True),
            NestedField(10, "return_reason", StringType(), required=True),
            NestedField(11, "channel", StringType(), required=True),
        )

        tbl = catalog.create_table(
            "default.historical_pos_orders",
            schema=iceberg_schema,
            location=gcs_table_uri,
            properties={"format-version": "2", "write.parquet.compression-codec": "snappy"},
        )

        chunk_size = 100_000
        num_chunks = (n_rows + chunk_size - 1) // chunk_size
        for c_idx in range(num_chunks):
            offset = c_idx * chunk_size
            cur_len = min(chunk_size, n_rows - offset)
            order_ids = list(range(offset + 1, offset + cur_len + 1))
            order_dates = [None] * cur_len
            shopper_ids = [0] * cur_len
            product_ids = [0] * cur_len
            categories = [""] * cur_len
            quantities = [1] * cur_len
            unit_prices = [0.0] * cur_len
            total_amounts = [0.0] * cur_len
            is_returned = [False] * cur_len
            return_reasons = ["None"] * cur_len
            channels = ["web"] * cur_len

            for i in range(cur_len):
                day_idx = int((rng_random() ** 0.88) * total_days)
                if day_idx >= total_days:
                    day_idx = total_days - 1
                if is_holiday[day_idx] and rng_random() < 0.15:
                    day_idx = min(total_days - 1, day_idx + rng_randint(0, 14))

                sid = rng_randint(1, n_shoppers)
                if rng_random() < 0.55:
                    aff_list = shopper_affs[sid - 1]
                    aff_cat = aff_list[int(rng_random() * len(aff_list))]
                    hero_cands = cat_to_hero_pids.get(aff_cat)
                    if hero_cands and rng_random() < 0.55:
                        pid = hero_cands[int(rng_random() * len(hero_cands))]
                    else:
                        cands = cat_to_pids[aff_cat]
                        pid = cands[int(rng_random() * len(cands))]
                else:
                    pid = prod_ids[bisect_left(cum_weights, rng_random() * total_w)]

                qty = 1
                if (pid == 1 or pid == 3) and day_idx >= surge_start_idx:
                    rq = rng_random()
                    qty = 1 if rq < 0.55 else (2 if rq < 0.90 else 3)
                elif rng_random() < 0.14:
                    qty = 2

                price = prod_price[pid]
                tot = round(price * qty, 2)

                ret = False
                reason = "None"
                if pid == 1:
                    if rng_random() < 0.23:
                        ret = True
                        rr = rng_random()
                        reason = "Too Small" if rr < 0.82 else ("Changed Mind" if rr < 0.94 else "Wrong Color")
                elif pid == 6 and day_idx >= gasket_start_idx:
                    if rng_random() < 0.28:
                        ret = True
                        rr = rng_random()
                        reason = "Leaking Gasket" if rr < 0.78 else ("Defective Part" if rr < 0.94 else "Changed Mind")
                elif pid in (2, 3, 4, 7):
                    if rng_random() < 0.035:
                        ret = True
                        reason = healthy_reasons[int(rng_random() * 3)]
                else:
                    if rng_random() < 0.07:
                        ret = True
                        reason = other_reasons[int(rng_random() * 4)]

                rc = rng_random()
                ch = "web" if rc < 0.46 else ("mobile_app" if rc < 0.85 else "store_pos")

                order_dates[i] = date_lookup[day_idx]
                shopper_ids[i] = sid
                product_ids[i] = pid
                categories[i] = prod_cat[pid]
                quantities[i] = qty
                unit_prices[i] = price
                total_amounts[i] = tot
                is_returned[i] = ret
                return_reasons[i] = reason
                channels[i] = ch

            batch_table = pa.table(
                {
                    "order_id": pa.array(order_ids, type=pa.int64()),
                    "order_date": pa.array(order_dates, type=pa.date32()),
                    "shopper_id": pa.array(shopper_ids, type=pa.int32()),
                    "product_id": pa.array(product_ids, type=pa.int32()),
                    "category": pa.array(categories, type=pa.string()),
                    "quantity": pa.array(quantities, type=pa.int32()),
                    "unit_price": pa.array(unit_prices, type=pa.float64()),
                    "total_amount": pa.array(total_amounts, type=pa.float64()),
                    "is_returned": pa.array(is_returned, type=pa.bool_()),
                    "return_reason": pa.array(return_reasons, type=pa.string()),
                    "channel": pa.array(channels, type=pa.string()),
                },
                schema=arrow_schema,
            )
            tbl.append(batch_table)
            print(f"  Appended chunk {c_idx + 1}/{num_chunks} ({offset + cur_len:,}/{n_rows:,} rows) in {time.perf_counter() - t0:.1f}s")

        # Write metadata/version-hint.text pointing to the latest metadata JSON filename
        latest_meta_path = tbl.metadata_location
        latest_meta_name = latest_meta_path.rsplit("/", 1)[-1]
        hint_blob = bucket.blob(f"{ICEBERG_PREFIX}/metadata/version-hint.text")
        hint_blob.upload_from_string(latest_meta_name, content_type="text/plain")
        print(f"Wrote {n_rows:,}-row Iceberg table to {gcs_table_uri} in {time.perf_counter() - t0:.1f}s")
        print(f"Latest metadata: {latest_meta_name} (saved in version-hint.text)")

    return {
        "uri": gcs_table_uri,
        "rows": n_rows,
        "latest_metadata": latest_meta_name,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate TrendCart operational data & GCS Iceberg lakehouse.")
    parser.add_argument("--iceberg-only", action="store_true", help="Reuse existing data/*.json and only rebuild GCS Iceberg table.")
    parser.add_argument("--rows", type=int, default=1_000_000, help="Number of historical POS rows in GCS Iceberg (default: 1,000,000).")
    args = parser.parse_args()

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    if args.iceberg_only and (DATA_DIR / "products.json").is_file() and (DATA_DIR / "shoppers.json").is_file():
        products = json.loads((DATA_DIR / "products.json").read_text())
        shoppers = json.loads((DATA_DIR / "shoppers.json").read_text())
        print(f"Reusing existing operational JSONs ({len(products)} products, {len(shoppers)} shoppers).")
    else:
        products = build_products()
        shoppers = build_shoppers()
        reviews = build_reviews(products, shoppers)
        live_events = build_live_cart_events(products, shoppers)

        (DATA_DIR / "products.json").write_text(json.dumps(products, indent=2))
        (DATA_DIR / "shoppers.json").write_text(json.dumps(shoppers, indent=2))
        (DATA_DIR / "reviews.json").write_text(json.dumps(reviews, indent=2))
        (DATA_DIR / "live_cart_events.json").write_text(json.dumps(live_events, indent=2))

        print(
            f"Saved local operational JSONs: {len(products)} products, "
            f"{len(shoppers)} shoppers, {len(reviews)} reviews, {len(live_events)} live cart events."
        )
    info = build_and_upload_iceberg(products, shoppers, n_rows=args.rows)
    print("Iceberg summary:", json.dumps(info, indent=2))


if __name__ == "__main__":
    main()
