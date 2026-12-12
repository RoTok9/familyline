// One question a week, the same for everyone in a family. Every question is a warm one: nothing about loss, regret or hard times.
// Replace a question in place (same position) so other weeks keep theirs.
// Order is fixed; each family starts at a different point in the list.
export const QUESTIONS = [
  "What is the first home you remember living in, and what did it smell like?",
  "What was the best meal we ever had together?",
  "What was the first car you owned, and where did it take you?",
  "Which family trip do you still think about, and why that one?",
  "What is something you got in trouble for as a kid that seems funny now?",
  "Who taught you how to cook your favorite dish?",
  "What was your first job, and what did you spend the money on?",
  "What song takes you straight back to a certain summer?",
  "What is the kindest thing someone in this family has done for you?",
  "What did your bedroom look like when you were ten?",
  "What holiday tradition do you hope never changes?",
  "What is the happiest hello you remember, at a door, an airport or a driveway?",
  "What is a small moment from this past year you want to remember?",
  "Who was your best friend growing up, and what did you get up to?",
  "What did a normal Saturday look like when you were a kid?",
  "What is the best advice a grandparent ever gave you?",
  "Which family pet has the best story?",
  "What was the day you were most proud of someone in this family?",
  "What is a recipe this family should never lose?",
  "What was school like for you at fifteen?",
  "What is the story behind your name?",
  "What was the worst haircut, outfit or phase you went through?",
  "What is the bravest thing you have ever done?",
  "Where were you when you got the best news of your life?",
  "What did you want to be when you grew up?",
  "What is a place you would take the whole family back to?",
  "What was the first thing you remember saving up for?",
  "What is a saying in this family that outsiders would not understand?",
  "What was the best gift you ever received, and who gave it?",
  "What is something you believed as a child that turned out not to be true?",
  "What is the best snow day, rainy day or summer day you remember?",
  "What is something you were once terrible at and are good at now?",
  "Who in the family are you most like, and how?",
  "What game or sport did you play the most growing up?",
  "What was your wedding day, graduation day or another big day really like?",
  "What is the funniest thing that ever happened at a family dinner?",
  "What did your parents do for work, and what did you think of it as a kid?",
  "What is something you made with your own hands that you are proud of?",
  "What movie or show did we all watch together more than once?",
  "What is a time you laughed so hard you could not stop?",
  "What was the first trip you took without your parents?",
  "What is a tradition from your childhood that we should bring back?",
  "What did you do the summer you turned sixteen?",
  "Who in the family tells the best stories, and which one do you always ask for?",
  "What is the best surprise you ever pulled off, or had pulled on you?",
  "What was a time the whole family pulled together?",
  "What is a sound, sight or smell that means home to you?",
  "What is something you are glad you did even though you were scared?",
  "What was your neighborhood like growing up?",
  "What is your favorite photo of this family, and what was happening just outside the frame?",
  "What do you hope this family is still doing twenty years from now?",
  "What was the first concert, game or big event you went to?",
  "What did you love doing as a kid that you would still do today?",
  "What is one thing you want the next generation to know about you?",
  "What was the best birthday you ever had?",
  "What is a story about your parents that you love to tell?",
  "When did you feel most at home somewhere new?",
  "What is the best money you ever spent?",
  "What is the longest you ever stayed up, and what for?",
  "What from this week would you put in the family book?"
];

// Monday-based week key in UTC, e.g. "2026-W50".
export function weekKey(d = new Date()) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = t.getUTCFullYear();
  const w = Math.ceil(((t - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7);
  return y + "-W" + String(w).padStart(2, "0");
}

// Weeks since a fixed Monday, so the index keeps counting across year ends.
export function weekIndex(key) {
  const [y, w] = key.split("-W").map(Number);
  const jan4 = new Date(Date.UTC(y, 0, 4));
  const mon = new Date(jan4);
  mon.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() || 7) - 1) + (w - 1) * 7);
  return Math.floor((mon - Date.UTC(2026, 0, 5)) / (7 * 86400000));
}

export function questionFor(key, seed) {
  const n = QUESTIONS.length;
  return QUESTIONS[(((weekIndex(key) + seed) % n) + n) % n];
}
