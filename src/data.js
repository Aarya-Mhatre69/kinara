// Points of interest, dialogue (Marathi + English), schedules, characters, easter eggs.
export const POIS = [
  { id: 'jetty',   label: 'Mora jetty',          c: [0, -26],  lane: [0, -26], cap: 14, r0: 0,   dr: 0,   skip: 0,  act: 'Waiting by the boats at the jetty' },
  { id: 'market',  label: 'Fish market',         c: [-25, 22], lane: [-25, 12], cap: 16, r0: 6.5, dr: 0.9, skip: 0,  act: 'Haggling at the fish market' },
  { id: 'chai',    label: 'Ganesh chai stall',   c: [9, 33],   lane: [10, 40], cap: 12, r0: 3,   dr: 0.8, skip: 11, act: 'Having cutting chai' },
  { id: 'nets',    label: 'Net-mending beach',   c: [-62, 6],  lane: [-62, 12], cap: 8, r0: 2,   dr: 0.8, skip: 0,  act: 'Mending nets on the shore', pose: 'crouch' },
  { id: 'temple',  label: 'Ekvira Aai temple',   c: [75, 53],  lane: [75, 40], cap: 14, r0: 3,   dr: 0.8, skip: 0,  act: 'Praying at the temple' },
  { id: 'cricket', label: 'Gully cricket ground', c: [-75, 61], lane: [-75, 40], cap: 12, r0: 0,  dr: 0,   skip: 0,  act: 'Playing gully cricket' },
  { id: 'beach',   label: 'Sunset beach',        c: [40, 5],   lane: [40, 12], cap: 12, r0: 2,   dr: 1.0, skip: 0,  act: 'Watching the sea' },
];

export const LINES = {
  greet: [['नमस्कार! कसं काय?', 'Namaskar! How are you?'], ['अरे, तूच का! बरा आहेस ना?', 'Oh, it’s you! All well?'], ['चल, एक चहा घेऊया!', 'Come, let’s have a chai!'], ['आज उशीर झाला की रे!', 'You’re late today!'], ['घरी सगळे ठीक?', 'Everyone fine at home?']],
  jetty: [
    ['आज समुद्र शांत आहे रे.', 'The sea is calm today.'],
    ['भरतीच्या आत बोट काढा!', 'Take the boat out before high tide!'],
    ['दोर सोड, निघूया!', 'Let go of the rope, let’s go!'],
    ['आज पापलेट मिळायला हवेत.', 'Hope we catch pomfret today.'],
    ['वारा पश्चिमेचा आहे, जाळं टाकू.', 'West wind — good time to cast the net.'],
  ],
  market: [
    ['ताजे पापलेट! घ्या घ्या!', 'Fresh pomfret! Come, buy!'],
    ['बोंबील स्वस्त झाले, ताई.', 'Bombil is cheap today, sister.'],
    ['थोडा भाव कमी करा की!', 'Come on, lower the price a bit!'],
    ['सुरमई एकदम ताजी आहे.', 'The surmai is perfectly fresh.'],
    ['आज कोळंबी घेऊन जा.', 'Take some prawns home today.'],
  ],
  chai: [
    ['एक कटिंग दे रे!', 'One cutting chai, please!'],
    ['वडापाव गरम आहे का?', 'Is the vada pav hot?'],
    ['काय म्हणतोस, कसं चाललंय?', 'Hey, how’s life?'],
    ['पाऊस येणार वाटतं.', 'Looks like rain is coming.'],
    ['आज जेएनपीटीला ट्रॅफिक आहे म्हणे.', 'Heard the JNPT road is jammed today.'],
  ],
  nets: [
    ['जाळं पुन्हा फाटलं!', 'The net is torn again!'],
    ['नवीन दोरी आणायला हवी.', 'We need new rope.'],
    ['माझ्या आजोबांनी हे जाळं विणलं होतं.', 'My grandfather wove this net.'],
  ],
  temple: [
    ['आई एकवीरेचा उदो उदो!', 'Hail Mother Ekvira!'],
    ['आरतीची वेळ झाली.', 'It’s time for aarti.'],
    ['नारळ फोडा, आशीर्वाद घ्या.', 'Break a coconut, take blessings.'],
  ],
  cricket: [
    ['चौका!', 'Four!'],
    ['षटकार! बॉल समुद्रात गेला!', 'Six! The ball went into the sea!'],
    ['आऊट आहे रे, बाद!', 'You’re out, man!'],
    ['आता माझी बॅटिंग!', 'My turn to bat!'],
  ],
  beach: [
    ['किती सुंदर सूर्यास्त!', 'What a beautiful sunset!'],
    ['तो बघ, अटल सेतू तिकडे दिसतोय.', 'Look, Atal Setu is visible over there.'],
    ['अरे, एक फोटो काढ ना!', 'Hey, take a photo, will you!'],
    ['इथे फ्लेमिंगो पण दिसतात म्हणे.', 'They say you can see flamingos here too.'],
  ],
  rain: [
    ['अरे, पाऊस येतोय, घाई कर!', 'Hey, it’s pouring — hurry up!'],
    ['छत्री आणली का?', 'Did you bring an umbrella?'],
    ['किती चिखल झालाय!', 'Look at all this mud!'],
    ['समुद्र आज खवळलाय.', 'The sea is rough today.'],
    ['चहा घेऊया, पाऊस थांबेल.', 'Let’s have tea until it stops.'],
  ],
  school: [
    ['शाळेची घंटा वाजली!', 'The school bell has rung!'],
    ['तू गृहपाठ केलास का?', 'Did you do your homework?'],
    ['आज खेळाचा तास आहे!', 'We have the games period today!'],
    ['मी पहिला आलो!', 'I came first!'],
  ],
  walk: [
    ['आज किती गर्दी आहे!', 'So crowded today!'],
    ['चला, जेवायची वेळ झाली.', 'Come on, time to eat.'],
    ['आज उशीर झाला.', 'I’m late today.'],
    ['नमस्कार, कसं काय?', 'Namaskar, how are you?'],
  ],
};

// weights per period: morning 5-9, midday 9-16, evening 16-20, late 20-22.5 (else: home)
export const SCHED = {
  fisher:  [{ jetty: 5, nets: 2, chai: 1 }, { nets: 3, chai: 2, home: 2, market: 1 }, { chai: 3, temple: 2, beach: 1, home: 1 }, { home: 4, chai: 1 }],
  kolin:   [{ market: 6, jetty: 1, home: 1 }, { market: 4, home: 2, chai: 1 }, { market: 2, temple: 2, home: 2, beach: 1 }, { home: 5 }],
  kid:     [{ school: 6, home: 1, cricket: 1 }, { school: 6, cricket: 1, home: 1 }, { cricket: 6, beach: 2, home: 1 }, { home: 5, chai: 1 }],
  old:     [{ temple: 3, chai: 2, home: 2 }, { home: 3, chai: 2, temple: 1 }, { temple: 4, chai: 2, home: 1 }, { home: 5 }],
  tourist: [{ beach: 3, jetty: 2, chai: 1 }, { beach: 3, market: 2, chai: 2, temple: 1, jetty: 1 }, { beach: 4, jetty: 2, chai: 2, temple: 1 }, { beach: 2, chai: 2, home: 1 }],
  vendor:  [{ home: 1 }, { home: 1 }, { home: 1 }, { home: 1 }],
};

export const ROLE_LABEL = { fisher: 'Fisherman', kolin: 'Koli woman', kid: 'Child', old: 'Elder', tourist: 'Visitor', vendor: 'Local', walker: 'Local' };

export const NAMES = {
  m: ['Rajesh', 'Sanjay', 'Dilip', 'Prakash', 'Vishal', 'Santosh', 'Ramesh', 'Anil', 'Kishor', 'Nitin', 'Mahesh', 'Suresh'],
  f: ['Sunita', 'Anita', 'Rekha', 'Mangal', 'Vaishali', 'Shobha', 'Pooja', 'Jyoti', 'Kalpana', 'Sangita'],
  k: ['Aarav', 'Om', 'Sai', 'Siddhi', 'Prathmesh', 'Riya', 'Tanvi', 'Yash'],
  t: ['Karan', 'Neha', 'Aditi', 'Rohan', 'Ishaan', 'Tanya'],
};

// (superseded by NAMED below — kept only so old prototypes that import it keep working)
export const NAMED_V1 = [
  { name: 'Narendra Kaka', role: 'fisher', bio: 'Third-generation fisherman. Reads the tides like a newspaper and mends nets every afternoon.' },
  { name: 'Sulochana Tai', role: 'vendor', g: 'f', fixed: { poi: 'market', from: 6, to: 19 }, bio: 'Sells the best pomfret in Mora. Never accepts the first price offered.' },
  { name: 'Ganesh', role: 'vendor', g: 'm', fixed: { poi: 'chai', from: 5.5, to: 23 }, bio: 'Runs the chai stall. Knows everyone’s gossip and everyone’s order.' },
  { name: 'Kamal Aaji', role: 'old', g: 'f', bio: 'Has watched the sea from this shore for eighty years. Feeds Bhura the dog.' },
  { name: 'Pintya', role: 'kid', bio: 'Captain of the gully cricket team. Hit a six into the sea once. Still talks about it.' },
  { name: 'Meera', role: 'tourist', g: 'f', bio: 'Photographer from Navi Mumbai chasing golden hour and flamingos.' },
  { name: 'Guruji', role: 'vendor', g: 'm', fixed: { poi: 'temple', from: 6, to: 20.5 }, old: true, bio: 'Priest of the Ekvira Aai temple. Rings the bell at dusk.' },
];

// Named characters. `plan` = [hour, place, what they are doing] — the day they live.
// Places: home, jetty, nets, beach, market, chai, temple, school, cricket.  hub: 0 fishing hamlet by the sea, 1 Uran town, 2 outer neighbourhood.
export const NAMED = [
  { name: 'Narendra Kaka', role: 'fisher', g: 'm', hub: 0, bio: 'Third-generation fisherman. Reads the tides like a newspaper and mends nets every afternoon.',
    plan: [[0, 'home', 'Asleep at home'], [4.8, 'jetty', 'Heading out with the boats'], [8.5, 'nets', 'Mending nets on the shore'], [11.5, 'chai', 'Chai and the newspaper'], [13.3, 'home', 'Lunch and a nap'], [16, 'nets', 'Repairing the afternoon nets'], [18.3, 'temple', 'Evening prayers'], [19.8, 'chai', 'Gossip with the old crowd'], [21.5, 'home', 'Winding down at home']] },
  { name: 'Sulochana Tai', role: 'kolin', g: 'f', hub: 0, bio: 'Sells the best pomfret in the hamlet. Never accepts the first price offered.',
    plan: [[0, 'home', 'Asleep at home'], [4.2, 'jetty', 'Buying the fresh catch'], [6, 'market', 'Selling pomfret'], [13, 'home', 'Lunch break'], [14.5, 'market', 'Afternoon at the stall'], [18.2, 'temple', 'Lighting a lamp'], [19.5, 'home', 'Cooking dinner']] },
  { name: 'Ganesh', role: 'vendor', g: 'm', hub: 1, fixed: 'chai', bio: 'Runs the chai stall. Knows everyone’s gossip and everyone’s order.',
    plan: [[0, 'home', 'Asleep at home'], [5.3, 'chai', 'Opening the chai stall'], [23, 'home', 'Closing up for the night']] },
  { name: 'Kamal Aaji', role: 'old', g: 'f', hub: 1, bio: 'Has watched this town for eighty years. Feeds every dog on her lane.',
    plan: [[0, 'home', 'Asleep at home'], [5.2, 'temple', 'Morning aarti'], [7.5, 'chai', 'Sipping her tea'], [9.5, 'home', 'Resting at home'], [15.5, 'temple', 'Afternoon bhajans'], [17.5, 'chai', 'Watching the street go by'], [19.5, 'home', 'Early dinner']] },
  { name: 'Pintya', role: 'kid', g: 'm', hub: 1, bio: 'Captain of the gully cricket team. Hit a six into the creek once. Still talks about it.',
    plan: [[0, 'home', 'Asleep at home'], [7, 'school', 'Off to school'], [13.5, 'home', 'Lunch and homework'], [15.8, 'cricket', 'Gully cricket!'], [18.5, 'chai', 'Snacks with friends'], [19.7, 'home', 'Dinner at home']] },
  { name: 'Meera', role: 'tourist', g: 'f', hub: 0, bio: 'Photographer from Navi Mumbai, chasing golden hour and flamingos.',
    plan: [[0, 'home', 'Asleep at the guesthouse'], [5.6, 'beach', 'Chasing sunrise with her camera'], [8.5, 'chai', 'Breakfast'], [10, 'market', 'Browsing the market'], [12.5, 'jetty', 'Watching the boats'], [15, 'chai', 'A cold drink'], [17, 'beach', 'Golden-hour photos'], [19.5, 'chai', 'Street-food dinner'], [21.5, 'home', 'Back to the guesthouse']] },
  { name: 'Guruji', role: 'vendor', g: 'm', hub: 1, old: true, bio: 'Priest of the neighbourhood temple. Rings the bell at dusk.',
    plan: [[0, 'home', 'Asleep at home'], [5, 'temple', 'Morning puja'], [12, 'home', 'Midday rest'], [16.5, 'temple', 'Preparing the evening aarti'], [20.5, 'home', 'Home for the night']] },
  { name: 'Sunita Madam', role: 'vendor', g: 'f', hub: 1, bio: 'Teaches Marathi at the primary school. Her students are afraid of her red pen.',
    plan: [[0, 'home', 'Asleep at home'], [7.3, 'school', 'Teaching at the school'], [13.5, 'market', 'Picking up vegetables'], [14.5, 'home', 'Marking notebooks'], [17.8, 'temple', 'Evening darshan'], [19.5, 'home', 'Dinner with family']] },
  { name: 'Raju', role: 'vendor', g: 'm', hub: 1, bio: 'The milkman. Up before the roosters, knows every doorbell in town.',
    plan: [[0, 'home', 'Asleep at home'], [4.5, 'market', 'Delivering milk'], [7, 'chai', 'Tea break'], [8.5, 'home', 'Resting'], [16.5, 'market', 'Evening milk run'], [18.5, 'chai', 'Chatting with Ganesh'], [20.5, 'home', 'Early to bed']] },
  { name: 'Kishor', role: 'fisher', g: 'm', hub: 2, bio: 'Hauls crates at the market and dreams of owning a boat.',
    plan: [[0, 'home', 'Asleep at home'], [5, 'chai', 'Early tea'], [6, 'market', 'Hauling crates'], [11, 'chai', 'Mid-morning chai'], [13, 'home', 'Lunch'], [16, 'cricket', 'A game of cricket'], [18.5, 'temple', 'Prayers'], [20, 'chai', 'Late chai'], [22, 'home', 'Home for the night']] },
  { name: 'Rekha Tai', role: 'kolin', g: 'f', hub: 2, fixed: 'market', bio: 'Her vegetable stall has stood at the same corner for twenty years.',
    plan: [[0, 'home', 'Asleep at home'], [6.5, 'market', 'Setting up the vegetable stall'], [13, 'home', 'Lunch'], [15, 'market', 'Afternoon sales'], [19, 'temple', 'Evening prayer'], [20, 'home', 'Dinner']] },
  { name: 'Asha', role: 'kid', g: 'f', hub: 2, bio: 'Top of her class and fastest runner in the lane.',
    plan: [[0, 'home', 'Asleep at home'], [7.2, 'school', 'At school'], [13.3, 'home', 'Homework'], [16, 'cricket', 'Playing with her cousins'], [18.4, 'temple', 'Lighting lamps with Aaji'], [19.5, 'home', 'Dinner']] },
  { name: 'Dr. Patil', role: 'vendor', g: 'm', hub: 1, old: true, bio: 'The town’s family doctor for forty years. Still makes house calls on foot.',
    plan: [[0, 'home', 'Asleep at home'], [8.5, 'chai', 'Morning tea'], [9.5, 'market', 'Walking his rounds'], [13, 'home', 'Lunch'], [17, 'chai', 'Evening tea'], [18.5, 'temple', 'Quiet prayer'], [20, 'home', 'Reading at home']] },
  { name: 'Babu Bhai', role: 'vendor', g: 'm', hub: 2, fixed: 'chai', bio: 'Runs the other tea shop. Friendly rivals with Ganesh, to hear them tell it.',
    plan: [[0, 'home', 'Asleep at home'], [5.8, 'chai', 'Opening the tea shop'], [22.5, 'home', 'Closing up']] },
];

// Quiet rewards for staying with someone: after `t` seconds of following, they share something (never advertised in the UI).
export const SECRETS = {
  'Narendra Kaka': { t: 45, motif: 0, line: 'Kaka hums an old Koli song while he works. “My father sang it to the tide.”' },
  'Sulochana Tai': { t: 40, motif: 1, line: 'Tai slips an extra pomfret into a child’s bag. “Don’t tell anyone.”' },
  'Ganesh': { t: 40, motif: 2, line: 'Ganesh pours one chai for no one in particular. It’s for the stray who visits at dusk.' },
  'Kamal Aaji': { t: 35, motif: 0, line: 'Aaji whispers: “In my day, the sea came right up to this lane.”' },
  'Pintya': { t: 35, motif: 3, line: 'Pintya has been saving a secret kite for the first windy evening.' },
  'Meera': { t: 40, motif: 1, line: 'Meera counts her change twice, smiles, and buys a flower for the temple.' },
  'Guruji': { t: 50, motif: 2, line: 'Guruji: “Stillness is also a kind of work.” The bell answers softly.' },
  'Sunita Madam': { t: 40, motif: 3, line: 'Sunita Madam keeps a drawer of the notes her students once passed in class.' },
  'Raju': { t: 40, motif: 0, line: 'Raju has memorised every bus timetable in Uran. He never rides any of them.' },
  'Kishor': { t: 40, motif: 2, line: 'Kishor stacks the crates just so — a tiny rhythm only he can hear.' },
  'Rekha Tai': { t: 40, motif: 1, line: 'Rekha Tai arranges her vegetables by colour when she thinks nobody is watching.' },
  'Asha': { t: 35, motif: 3, line: 'Asha draws the harbour in the margin of her notebook, with a boat that is always smiling.' },
  'Dr. Patil': { t: 45, motif: 0, line: 'Dr. Patil prescribes the same thing to half the village: a walk by the sea.' },
  'Babu Bhai': { t: 40, motif: 2, line: 'Babu Bhai’s tea shop has never closed on a rainy day. Not once.' },
};

export const FRIENDS = { // who greets whom by name when they meet
  'Narendra Kaka': ['Kamal Aaji', 'Babu Bhai', 'Guruji'], 'Sulochana Tai': ['Rekha Tai', 'Meera'], 'Ganesh': ['Babu Bhai', 'Raju', 'Kishor'], 'Kamal Aaji': ['Narendra Kaka', 'Guruji'],
  'Pintya': ['Asha', 'Raju'], 'Meera': ['Sulochana Tai', 'Rekha Tai'], 'Guruji': ['Narendra Kaka', 'Kamal Aaji', 'Dr. Patil'], 'Sunita Madam': ['Asha', 'Dr. Patil'], 'Raju': ['Pintya', 'Ganesh'],
  'Kishor': ['Ganesh', 'Raju'], 'Rekha Tai': ['Sulochana Tai', 'Meera'], 'Asha': ['Pintya', 'Sunita Madam'], 'Dr. Patil': ['Guruji', 'Sunita Madam'], 'Babu Bhai': ['Ganesh', 'Narendra Kaka'],
};

export const BRAND = { // ← put your own name and links here; the footer + loading screen pick them up
  name: 'Aarya Mhatre', tagline: 'Built slowly, with maps and affection', links: [['GitHub', 'https://github.com/Aarya-Mhatre69'], ['LinkedIn', 'https://www.linkedin.com/in/aarya-mhatre-3b98a7289']], // e.g. links: [['GitHub', 'https://github.com/you'], ['Portfolio', 'https://…']]
};

export const EGGS = {
  bell:    'The temple bell rings out across the village — “Ekvira Aai chi jai!”',
  bombil:  'Bombil (Bombay duck) is dried in the sea breeze — it is not a duck, it is a fish!',
  dog:     'Bhura the stray dog says woof. He wants vada pav.',
  ferry:   'Ferry horn! The boats from Bhaucha Dhakka have crossed this water for decades.',
  plane:   'A plane descends towards Navi Mumbai International Airport.',
  flamingo:'Flamingos! Thousands visit the Navi Mumbai wetlands every winter.',
};
