// Round 2, tagged by Claude on 2026-12-23 (applied with scripts/picker/autotag.mjs).
// Themes chosen by the user: fun places (arcade, shop, racing set pieces),
// home and giant food, adventure (survival camp, dungeon, arena, UFOs),
// factory and space station. About 70 curated models.
// Each pick: [kit/model, id, category, shape, rarity, en name, nb name, extra?]
// Size, slope direction and openings are measured from the model, not set here.
// Everything listed here goes into data/review.json until approved in the picker.

// Kit scales so pieces sit at the game's 1-cell grain (DECISIONS.md 66).
export const KIT_SCALES = {
  food: 2, // giant food: a burger is 0.38 raw
  furniture: 1, // next to the ~0.7-high figures; walls squeezed to one level (fill)
  factory: 1, // built on a 1-unit grid: conveyors tile
  survival: 2, // the tent is 0.56 raw; the palisade then tiles 1.0 wide
  "tower-defense": 0.7, // the UFOs
};

export const NEW_FAMILIES = {
  home: { en: "Home", nb: "Hjem", tables: ["typing", "target", "daily"] },
};

const walk = { movement: "walk" },
  fly = { movement: "fly" },
  noTop = { standOn: false },
  // Furniture walls are 1.29 high: one level, the model stretched to fit it.
  oneLevel = { size: [1, 1, 1], fill: true };

export const PICKS = [
  // --- city: arcade (mini-arcade) ---
  [
    "mini-arcade/arcade-machine",
    "city.arcade_machine",
    "prop",
    "prop",
    "uncommon",
    "Arcade machine",
    "Spilleautomat",
    noTop,
  ],
  ["mini-arcade/claw-machine", "city.claw_machine", "prop", "prop", "rare", "Claw machine", "Klokran", noTop],
  [
    "mini-arcade/air-hockey",
    "city.air_hockey",
    "prop",
    "prop",
    "uncommon",
    "Air hockey table",
    "Airhockeybord",
  ],
  [
    "mini-arcade/basketball-game",
    "city.basketball_game",
    "prop",
    "prop",
    "uncommon",
    "Basketball game",
    "Basketballspill",
    noTop,
  ],
  [
    "mini-arcade/dance-machine",
    "city.dance_machine",
    "prop",
    "prop",
    "rare",
    "Dance machine",
    "Dansemaskin",
    noTop,
  ],
  [
    "mini-arcade/pinball",
    "city.pinball",
    "prop",
    "prop",
    "uncommon",
    "Pinball machine",
    "Flipperspill",
    noTop,
  ],
  ["mini-arcade/prize-wheel", "city.prize_wheel", "prop", "prop", "rare", "Prize wheel", "Lykkehjul", noTop],
  [
    "mini-arcade/vending-machine",
    "city.vending_machine",
    "prop",
    "prop",
    "common",
    "Vending machine",
    "Brusautomat",
  ],
  // --- city: shop (mini-shop) ---
  ["mini-shop/shopping-cart", "city.shopping_cart", "prop", "decor", "common", "Shopping cart", "Handlevogn"],
  ["mini-shop/display-fruit", "city.fruit_stand", "prop", "prop", "common", "Fruit stand", "Fruktdisk"],
  [
    "mini-shop/display-flowers",
    "city.flower_stand",
    "prop",
    "prop",
    "common",
    "Flower stand",
    "Blomsterdisk",
  ],
  ["mini-shop/display-bread", "city.bread_stand", "prop", "prop", "common", "Bread stand", "Brøddisk"],
  [
    "mini-shop/gacha-machine",
    "city.gacha_machine",
    "prop",
    "decor",
    "uncommon",
    "Toy capsule machine",
    "Lekeautomat",
  ],
  [
    "mini-shop/cash-register",
    "city.cash_register",
    "prop",
    "prop",
    "common",
    "Checkout counter",
    "Kasseapparat",
  ],
  // --- city: racing set pieces (racing kit) ---
  ["racing/grandStandCovered", "city.grandstand", "building", "block", "uncommon", "Grandstand", "Tribune"],
  [
    "racing/flagCheckers",
    "city.flag_checkered",
    "prop",
    "prop",
    "common",
    "Checkered flag",
    "Målflagg",
    noTop,
  ],

  // --- characters (mini kits, same rig as mini-characters) ---
  [
    "mini-arcade/character-gamer",
    "characters.gamer",
    "character",
    "character",
    "uncommon",
    "Gamer",
    "Gamer",
    walk,
  ],
  [
    "mini-shop/character-employee",
    "characters.shopkeeper",
    "character",
    "character",
    "common",
    "Shopkeeper",
    "Butikkansatt",
    walk,
  ],
  ["mini-dungeon/character-orc", "characters.orc", "character", "character", "rare", "Orc", "Ork", walk],
  [
    "mini-dungeon/character-human",
    "characters.hero",
    "character",
    "character",
    "uncommon",
    "Hero",
    "Helt",
    walk,
  ],
  [
    "mini-arena/character-soldier",
    "characters.guard",
    "character",
    "character",
    "uncommon",
    "Guard",
    "Vakt",
    walk,
  ],

  // --- home: furniture ---
  ["furniture/bedDouble", "home.bed_double", "prop", "prop", "uncommon", "Double bed", "Dobbeltseng"],
  ["furniture/loungeSofa", "home.sofa", "prop", "prop", "common", "Sofa", "Sofa"],
  ["furniture/loungeChair", "home.armchair", "prop", "prop", "common", "Armchair", "Lenestol"],
  ["furniture/tableRound", "home.table_round", "prop", "prop", "common", "Round table", "Rundt bord"],
  ["furniture/kitchenFridgeLarge", "home.fridge", "prop", "prop", "uncommon", "Fridge", "Kjøleskap"],
  ["furniture/kitchenStove", "home.stove", "prop", "prop", "common", "Stove", "Komfyr"],
  ["furniture/bathtub", "home.bathtub", "prop", "prop", "uncommon", "Bathtub", "Badekar"],
  ["furniture/toilet", "home.toilet", "prop", "prop", "common", "Toilet", "Toalett", noTop],
  ["furniture/televisionModern", "home.tv", "prop", "prop", "uncommon", "TV", "TV", noTop],
  ["furniture/bookcaseOpen", "home.bookcase", "prop", "prop", "common", "Bookcase", "Bokhylle"],
  ["furniture/lampSquareFloor", "home.floor_lamp", "prop", "prop", "common", "Floor lamp", "Stålampe", noTop],
  ["furniture/pottedPlant", "home.potted_plant", "prop", "decor", "common", "Potted plant", "Potteplante"],
  ["furniture/rugRound", "home.rug_round", "floor", "floor", "common", "Round rug", "Rundt teppe"],
  ["furniture/floorFull", "home.wood_floor", "floor", "floor", "common", "Wooden floor", "Tregulv"],
  ["furniture/wall", "home.wall", "wall", "wall", "common", "House wall", "Husvegg", oneLevel],
  [
    "furniture/wallWindow",
    "home.wall_window",
    "wall",
    "wall",
    "common",
    "Wall with window",
    "Vegg med vindu",
    oneLevel,
  ],
  [
    "furniture/wallDoorway",
    "home.wall_door",
    "wall",
    "wall",
    "uncommon",
    "Wall with doorway",
    "Vegg med døråpning",
    { doorway: true, ...oneLevel },
  ],
  // --- home: giant food ---
  [
    "food/burger-cheese",
    "home.giant_burger",
    "prop",
    "prop",
    "uncommon",
    "Giant cheeseburger",
    "Kjempeostburger",
  ],
  ["food/donut-sprinkles", "home.giant_donut", "prop", "decor", "uncommon", "Giant donut", "Kjempesmultring"],
  [
    "food/cake-birthday",
    "home.giant_cake",
    "prop",
    "prop",
    "epic",
    "Giant birthday cake",
    "Kjempebursdagskake",
  ],
  ["food/ice-cream", "home.giant_ice_cream", "prop", "prop", "rare", "Giant ice cream", "Kjempeis", noTop],
  [
    "food/watermelon",
    "home.giant_watermelon",
    "prop",
    "prop",
    "uncommon",
    "Giant watermelon",
    "Kjempevannmelon",
  ],
  ["food/cupcake", "home.giant_cupcake", "prop", "decor", "common", "Giant cupcake", "Kjempemuffins"],

  // --- nature: survival camp ---
  ["survival/tent-canvas", "nature.camp_tent", "prop", "prop", "uncommon", "Camp tent", "Leirtelt", noTop],
  ["survival/workbench-anvil", "nature.anvil", "prop", "decor", "uncommon", "Anvil", "Ambolt"],
  ["survival/fence-fortified", "nature.palisade", "wall", "wall", "common", "Palisade", "Palisade"],

  // --- fantasy: dungeon, arena, archery ---
  ["mini-dungeon/potion", "fantasy.potion", "prop", "decor", "rare", "Potion", "Trylledrikk"],
  ["mini-dungeon/banner", "fantasy.banner", "prop", "prop", "common", "Banner", "Banner", noTop],
  ["mini-arena/statue", "fantasy.statue", "building", "prop", "epic", "Hero statue", "Heltestatue", noTop],
  ["mini-arena/trophy", "fantasy.trophy", "prop", "decor", "rare", "Trophy", "Pokal"],
  [
    "mini-arena/weapon-rack",
    "fantasy.weapon_rack",
    "prop",
    "prop",
    "uncommon",
    "Weapon rack",
    "Våpenstativ",
    noTop,
  ],
  [
    "mini-forest/target",
    "fantasy.archery_target",
    "prop",
    "prop",
    "common",
    "Archery target",
    "Blink",
    noTop,
  ],

  // --- space: UFOs and station ---
  ["tower-defense/enemy-ufo-a", "space.ufo", "vehicle", "vehicle", "rare", "UFO", "UFO", fly],
  [
    "tower-defense/enemy-ufo-c",
    "space.ufo_saucer",
    "vehicle",
    "vehicle",
    "epic",
    "Flying saucer",
    "Flygende tallerken",
    fly,
  ],
  [
    "space-station/computer-system",
    "space.computer",
    "prop",
    "prop",
    "uncommon",
    "Space computer",
    "Romdatamaskin",
  ],
  [
    "space-station/container-tall",
    "space.container",
    "prop",
    "prop",
    "common",
    "Space container",
    "Romcontainer",
  ],
  [
    "space-station/table-display-planet",
    "space.planet_table",
    "prop",
    "prop",
    "rare",
    "Planet hologram table",
    "Planethologram",
  ],

  // --- tech: factory ---
  [
    "factory/robot-arm-a",
    "tech.robot_arm",
    "prop",
    "prop",
    "rare",
    "Robot arm",
    "Robotarm",
    { ...noTop, size: [1, 3, 1] },
  ], // 3.2 high
  ["factory/cog-a", "tech.cog", "prop", "decor", "common", "Cog", "Tannhjul"],
  ["factory/box-large", "tech.crate_large", "prop", "prop", "common", "Large box", "Stor kasse"],
  ["factory/conveyor-stripe", "tech.conveyor", "floor", "floor", "common", "Conveyor belt", "Transportbånd"],
];
