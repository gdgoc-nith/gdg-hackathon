// Page-view content that the 3D cards in index.html do not carry.
// Everything else (schedule, prizes, sponsors, tracks, FAQ, venue, forms)
// is read from the <article data-station> cards, so the two views stay in sync.

// Team photos are hosted on Cloudinary. The originals run to several megabytes,
// so request a 500×500 crop around the face in the best format for the browser.
const cloud = path => `https://res.cloudinary.com/dzk3zgcxy/image/upload/c_fill,g_face,w_500,h_500,f_auto,q_auto/${path}`;

// Organising team. `photo` is optional (an image URL); without one the card
// draws a pixel portrait from the name.
export const TEAM = [
  { name: 'Omanshi Rajpurohit', role: 'PR and Outreach Lead', photo: cloud('v1798129646/omanshi-rajpurohit.webp') },
  { name: 'Prashant Bahuguna', role: 'Web Dev Lead', photo: cloud('v1798128906/team/year-3/prashant-bahuguna.jpg') },
  { name: 'Divyansh Jamwal', role: 'Co-Lead', photo: cloud('v1798129646/divyansh-jamwal.webp') },
  { name: 'Harsh Bhushan Pathak', role: 'Lead', photo: cloud('v1798128898/team/year-3/harsh-bhushan-pathak.jpg') },
  { name: 'Parthivi Pradhan', role: 'Student Coordinator', photo: cloud('v1798131210/parthivi-pradhan.webp') },
  { name: 'Daksh', role: 'Co-Lead', photo: cloud('v1798129646/daksh.webp') },
  { name: 'Saurabh Chauhan', role: 'Web Dev Lead', photo: cloud('v1798128855/team/year-3/saurabh.jpg') },
  { name: 'Atul Koundal', role: 'Operations Lead', photo: cloud('v1798128895/team/year-3/atul-koundal.jpg') },
  { name: 'Pradyuman Sharma', role: 'Open Source Lead', rank: 'wither', photo: cloud('v1798129646/pradyuman-sharma.webp') },
];

// Second-year members, shown in their own strip below the team.
export const EXECUTIVES = [
  { name: 'Adarsh Babu', photo: cloud('v1798128912/team/year-2/adarsh-babu.jpg') },
  { name: 'Mridul Gupta', photo: cloud('v1798128938/team/year-2/mridul.jpg') },
  { name: 'Deepak Negi', photo: cloud('v1798128922/team/year-2/deepak.jpg') },
  { name: 'Gauri', photo: cloud('v1798128927/team/year-2/gauri.jpg') },
  { name: 'Tirth Pansariya', photo: cloud('v1798128951/team/year-2/tirth.jpg') },
  { name: 'Dheeraj', photo: cloud('v1798128924/team/year-2/dheeraj.jpg') },
  { name: 'Shubham Sharma', photo: cloud('v1798128948/team/year-2/shubham-sharma.png') },
  { name: 'Tanishka Aggarwal', photo: cloud('v1798128950/team/year-2/tanishka-aggarwal.jpg') },
  { name: 'Yeshika', photo: cloud('v1798128955/team/year-2/yeshika.jpg') },
  { name: 'Ashish', photo: cloud('v1798128921/team/year-2/ashish.jpg') },
  { name: 'Karmveer Singh', photo: cloud('v1798128931/team/year-2/karmveer.jpg') },
  { name: 'Aryan Gupta', photo: cloud('v1798128919/team/year-2/aryan-gupta.jpg') },
  { name: 'Simran', photo: cloud('v1798128949/team/year-2/simran.jpg') },
  { name: 'Aditya', photo: cloud('v1798128915/team/year-2/aditya-sharma.jpg') },
  { name: 'Rijul Kaundal', photo: cloud('v1798128943/team/year-2/rijul.jpg') },
  { name: 'Nehin Binu', photo: cloud('v1798128940/team/year-2/nehin-binu.jpg') },
  { name: 'Mahesh Thakur', photo: cloud('v1798128934/team/year-2/mahesh-thakur.jpg') },
  { name: 'Muskan Thakur', photo: cloud('v1798128939/team/year-2/muskan.jpg') },
  { name: 'Khem Agrawal', photo: cloud('v1798128932/team/year-2/khem-agrawal.jpg') },
  { name: 'Parth Sahu', photo: cloud('v1798128944/team/year-2/sahu.jpg') },
  { name: 'Samar Puri' },
  { name: 'Vansh Chauhan', photo: cloud('v1798128953/team/year-2/vansh.jpg') },
  { name: 'Anushka Chaudhary', photo: cloud('v1798128917/team/year-2/anushka.jpg') },
  { name: 'Mishty', photo: cloud('v1798128936/team/year-2/mishty.jpg') },
  { name: 'Shivansh', photo: cloud('v1798128946/team/year-2/shivansh.jpg') },
  { name: 'Dyuman Tekchandani' },
  { name: 'Shubham Dhiman' },
  { name: 'Piyush Jha' },
].map(p => ({ ...p, role: 'Executive' }));

// Events the chapter has run. `boss` marks the featured card; `icon` picks its
// line icon in build.js (shield, branch, seed, flag, terminal).
export const PAST = [
  {
    boss: true, icon: 'shield', tag: 'Boss level · National hackathon', title: 'HackSecure ’26', meta: '10–11 March 2026 · NIT Hamirpur',
    text: 'A national-level security hackathon run under the ISEA Phase III programme of MeitY, Government of India. Teams built mobile device and application security tools.',
    stats: ['₹2,00,000+ prize pool', 'ISEA Phase III · MeitY'],
  },
  { icon: 'branch', tag: 'MLH-backed', title: 'Hacktoberfest Hack Day 2026', meta: '6-hour in-person hackathon', text: 'A day of building and shipping, backed by Major League Hacking.', stats: ['300+ attendees', '55+ projects'] },
  { icon: 'seed', tag: 'Freshers’ orientation', title: 'Genesis', meta: 'Two editions', text: 'Where first-years meet the chapter and start building.', stats: ['2 editions', '500+ attendees'] },
  { icon: 'flag', tag: 'National programme', title: 'Smart India Hackathon', meta: 'Campus rounds', text: 'Campus rounds for the 2025 and 2026 editions.', stats: ['2025', '2026'] },
  { icon: 'terminal', tag: 'Capture the Flag', title: 'Cryptex CTF', meta: 'Nimbus 2026', text: 'Our annual Capture the Flag at Nimbus 2026, the institute’s techfest.', stats: ['Annual', 'Nimbus techfest'] },
];

// The chapter in numbers, from the past year.
export const COMMUNITY = [
  { val: '9+', lbl: 'Events run', icon: 'calendar' },
  { val: '2,000+', lbl: 'Students joined', icon: 'users' },
  { val: '400+', lbl: 'Projects submitted', icon: 'code' },
];

// Sponsors and partners of past events.
export const BACKERS = [
  'Major League Hacking', 'ElevenLabs', 'n8n', '169Pi', 'Risers Cre8', 'webcmd by Slab Technology',
  'CipherSchools', '.xyz', 'Softgear Technologies', 'MeitY, Govt. of India', 'ISEA', 'Devfolio',
];

// Section labels used by the nav, the menu and the section headers.
export const SECTIONS = [
  { id: 'about', label: 'About' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'partners', label: 'Sponsors' },
  { id: 'awards', label: 'Prizes' },
  { id: 'crew', label: 'Team' },
  { id: 'past', label: 'Past events' },
  { id: 'quests', label: 'Tracks' },
  { id: 'contact', label: 'Contact' },
];

// Links into the old card ids (from the 3D view, shared links) land on the
// matching page-view section.
export const ALIASES = {
  welcome: 'about', schedule: 'timeline', sponsors: 'partners', prizes: 'awards',
  team: 'crew', tracks: 'quests', faq: 'contact', venue: 'contact', register: 'contact',
  mailbox: 'contact', top: 'top',
};
