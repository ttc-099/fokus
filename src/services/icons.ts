// src/services/icons.ts
// the 3D icons a roadmap can carry, each with the words of a topic it stands for.
// the pictures are Fluent Emoji by Microsoft (MIT, see public/icon-license.txt)

const files = import.meta.glob<string>("../assets/icons/*.webp", { eager: true, query: "?url&no-inline", import: "default" });
// 128 px copies for the picker and the rows, so 123 icons load quickly on a phone
const smallFiles = import.meta.glob<string>("../assets/icons/small/*.webp", { eager: true, query: "?url&no-inline", import: "default" });
const byName = (found: Record<string, string>) =>
  Object.fromEntries(Object.entries(found).map(([path, url]) => [path.split("/").pop()!.replace(".webp", ""), url]));
const pictures = byName(files);
const smallPictures = byName(smallFiles);

// grouped by kind, so the picker reads in an order
const WORDS: Record<string, string> = {
  // studying and thinking
  "books": "book, reading, literature, library, novel, study",
  "open-book": "story, poetry, poem, religion, bible, quran, theology, grammar",
  "graduation-cap": "exam, university, college, teaching, education, school",
  "pencil": "writing, essay, note taking, copywriting, blogging",
  "fountain-pen": "calligraphy, handwriting, lettering, journaling, penmanship",
  "scroll": "philosophy, constitution, mythology, ancient, latin",
  "brain": "psychology, neuroscience, memory, mind, cognitive, mental health",
  "light-bulb": "idea, creativity, innovation, invention, critical thinking, logic",
  "puzzle-piece": "puzzle, problem solving, algorithm, game theory, data structures",
  "bullseye": "goal, productivity, habit, focus, darts, marketing strategy",
  "alarm-clock": "time management, sleep, routine",
  "hourglass-done": "history, timeline, world war, revolution",
  "speech-balloon": "language, english, spanish, french, german, mandarin, chinese, arabic, malay, korean, japanese, italian, conversation, communication, linguistics",
  "megaphone": "marketing, public speaking, advertising, social media, debate, politics",
  "newspaper": "journalism, news, media, current affairs",
  // computers and technology
  "laptop": "programming, coding, python, c, c++, c#, javascript, typescript, java, haskell, rust, software, computer, computer science, web development, html, css, functional programming",
  "card-file-box": "database, database systems, sql, data, data modelling, spreadsheet, excel",
  "robot": "ai, artificial intelligence, machine learning, deep learning, robotics, robot, neural network, automation, agents",
  "globe-with-meridians": "internet, web, network, networking, computer networks, networked systems",
  "mobile-phone": "app, android, ios, mobile, swift, kotlin",
  "locked": "security, cybersecurity, cryptography, privacy, hacking, encryption",
  "gear": "engineering, mechanical engineering, mechanics, operating systems, devops, systems, cloud, docker, kubernetes, linux",
  "satellite-antenna": "radio, signal, satellite, telecommunications, electronics",
  "video-game": "game, gaming, game development, game design, unity, unreal",
  "joystick": "retro games, arcade, streaming",
  // science and maths
  "abacus": "math, maths, mathematics, arithmetic, algebra, number theory, counting, accounting",
  "triangular-ruler": "geometry, trigonometry, drafting, technical drawing, calculus, linear algebra",
  "bar-chart": "statistics, data science, data analysis, economics, analytics, probability",
  "microscope": "biology, microbiology, bacteria, cell, science, lab",
  "test-tube": "chemistry, organic chemistry, biochemistry, experiment",
  "dna": "genetics, dna, evolution, genome, biotechnology, bioinformatics",
  "magnet": "physics, magnetism, electricity, electromagnetism, quantum",
  "telescope": "astronomy, stars, stargazing, constellation, cosmology",
  "ringed-planet": "planet, space, solar system, universe, astrophysics",
  "rocket": "rocket, startup, aerospace, spacecraft, entrepreneurship, launch",
  "volcano": "geology, volcano, earthquake, earth science",
  "t-rex": "dinosaur, palaeontology, paleontology, fossil, reptile",
  "globe": "geography, climate, climate change, environment, earth, ecology, global",
  "sun-behind-cloud": "weather, meteorology, forecast",
  // art and making
  "artist-palette": "art, painting, watercolor, watercolour, watercolor painting, colour theory, color theory, design, ux, ui, illustration",
  "paintbrush": "acrylic, oil painting, brush, mural, miniature painting",
  "crayon": "drawing, sketching, colouring, doodle, anatomy drawing",
  "framed-picture": "art history, museum, landscape, gallery, photo editing",
  "camera": "photography, photo, camera, portrait",
  "clapper-board": "film, filmmaking, video editing, cinema, animation, screenwriting",
  "performing-arts": "acting, theatre, theater, drama, improv, comedy, dance",
  "amphora": "pottery, ceramics, clay, sculpture, archaeology",
  "swan": "origami, paper folding, papercraft, bird, birdwatching, ballet",
  "yarn": "knitting, crochet, yarn, weaving",
  "sewing-needle": "sewing, embroidery, tailoring, quilting",
  "scissors": "craft, crafts, hairdressing, barbering, haircut, scrapbooking",
  "dress": "fashion, clothes, styling, fashion design",
  "lipstick": "makeup, beauty, skincare, cosmetics",
  "magic-wand": "magic, magic tricks, illusion",
  "crystal-ball": "tarot, astrology, fortune, future",
  "toolbox": "diy, repair, plumbing, home improvement, maintenance",
  "hammer": "woodworking, carpentry, metalworking, blacksmithing",
  "building-construction": "construction, civil engineering, structural engineering",
  "house": "architecture, interior design, real estate, home, house",
  // music
  "guitar": "guitar, bass, ukulele, rock music, music",
  "musical-keyboard": "piano, keyboard, music theory, synth, composition, music",
  "violin": "violin, cello, orchestra, classical music, viola",
  "drum": "drum, drumming, percussion, rhythm, music",
  "microphone": "singing, vocals, podcast, podcasting, karaoke, rap, music, stand-up comedy",
  "headphone": "music production, dj, djing, sound, audio, mixing",
  "trumpet": "trumpet, brass, trombone, horn, music",
  "saxophone": "saxophone, jazz, blues, clarinet, flute, music",
  // food and drink
  "cooking": "cooking, cook, breakfast, kitchen, food, chef, recipe",
  "pot-of-food": "soup, stew, meal prep, nutrition, curry, diet, malaysian food",
  "bread": "bread, sourdough, sourdough baking, baking",
  "croissant": "pastry, french baking, viennoiserie",
  "birthday-cake": "cake, cake decorating, dessert",
  "doughnut": "doughnut, donut, sweets, chocolate, candy",
  "pizza": "pizza, italian cooking, pasta",
  "sushi": "sushi, japanese food, japanese cooking, seafood",
  "chopsticks": "noodles, ramen, chinese food, chinese cooking, korean food",
  "hot-beverage": "coffee, barista, espresso, latte art",
  "teapot": "tea, tea ceremony",
  "wine-glass": "wine, wine tasting, sommelier",
  "cocktail-glass": "cocktail, bartending, mixology",
  // nature and animals
  "potted-plant": "houseplant, plant, gardening, garden, bonsai",
  "seedling": "farming, agriculture, sustainability, permaculture, growing",
  "sunflower": "flower, floristry, botany, flower arranging",
  "evergreen-tree": "tree, forest, forestry, nature",
  "honeybee": "bee, beekeeping, insect, entomology",
  "dog-face": "dog, dog training, puppy, pet",
  "cat-face": "cat, kitten",
  "horse-face": "horse, horse riding, equestrian",
  "tropical-fish": "fish, aquarium, marine biology, ocean, zoology",
  // sport and outdoors
  "soccer-ball": "football, soccer, futsal",
  "basketball": "basketball, netball, volleyball",
  "tennis": "tennis, badminton, squash, table tennis, padel",
  "running-shoe": "running, marathon, fitness, exercise, workout, sport",
  "boxing-glove": "boxing, martial arts, mma, karate, self-defence, silat",
  "bicycle": "cycling, bicycle, bike",
  "skateboard": "skateboarding, skateboard, longboarding",
  "skis": "skiing, snowboarding, ski",
  "water-wave": "surfing, swimming, wave, oceanography",
  "goggles": "diving, scuba diving, snorkelling, freediving",
  "bow-and-arrow": "archery, hunting",
  "fishing-pole": "fishing, angling",
  "camping": "camping, hiking, survival, bushcraft, backpacking",
  "snow-capped-mountain": "climbing, mountaineering, mountain, bouldering",
  "chess-pawn": "chess, chess openings, board game, strategy",
  "lotus": "yoga, meditation, mindfulness, buddhism, wellbeing, stress",
  // travel and places
  "airplane": "travel, flying, aviation, pilot, airplane",
  "world-map": "map, navigation, travel planning, exploration, geopolitics",
  "compass": "orienteering, leadership, career, career planning",
  "sailboat": "sailing, boat, ship",
  "automobile": "car, driving, car repair",
  "racing-car": "racing, formula 1, motorsport",
  "motorcycle": "motorcycle, motorbike",
  "classical-building": "government, law school, rome, greece, civics, political science",
  "castle": "medieval, middle ages, knights, fairy tale, fantasy",
  "japanese-castle": "japan, samurai, anime, manga",
  "moai": "anthropology, culture, sociology, civilisation",
  // work and life
  "briefcase": "business, management, project management, job interview, interview, consulting, freelancing",
  "money-bag": "finance, personal finance, investing, stocks, money, budgeting, trading, banking, crypto",
  "balance-scale": "law, ethics, justice, contract law",
  "key": "negotiation, negotiate, success, property",
  "stethoscope": "medicine, health, first aid, nursing, anatomy, physiology, doctor",
  "red-heart": "relationships, dating, love, charity, volunteering",
  "teddy-bear": "parenting, childcare, baby, child development, toys",
};

export const ICONS = Object.keys(WORDS).filter((name) => pictures[name]);
export const pictureOf = (name: string, small = false) => (small ? smallPictures : pictures)[name];
export const nameOf = (icon: string) => icon[0].toUpperCase() + icon.slice(1).replaceAll("-", " ");

// the length of the longest word of an icon that the text has, so "machine learning"
// wins over "learning". a plural counts as its word
const fit = (icon: string, text: string) => Math.max(0, ...`${WORDS[icon]}, ${icon.replaceAll("-", " ")}`.split(", ")
  .filter((word) => new RegExp(`(^|[^a-z0-9])${word.replace(/[+#.]/g, "\\$&")}(s|es)?($|[^a-z0-9+#])`).test(text)).map((word) => word.length));

// the icons that suit a topic, the best one first
export const suited = (topic: string) => {
  const text = topic.toLowerCase();
  return ICONS.map((icon) => ({ icon, fit: fit(icon, text) })).filter((x) => x.fit > 0)
    .sort((a, b) => b.fit - a.fit).map((x) => x.icon);
};

// for the search box: any part of a name or of a word counts
export const searched = (typed: string) => {
  const text = typed.trim().toLowerCase();
  return ICONS.filter((icon) => icon.replaceAll("-", " ").includes(text) || WORDS[icon].includes(text));
};
