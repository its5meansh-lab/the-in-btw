/**
 * The In-Between — Seven Chapters & Fourteen Questions
 * Emotional progression:
 * Light -> Nostalgic -> Understanding -> Funny -> Meaningful -> Imaginative -> Reflective
 */

export const CHAPTERS = [
  {
    id: "c_0",
    number: "01",
    roman: "Chapter I",
    title: "The First Version",
    theme: "First impressions.",
    mood: "Light",
    questions: [
      {
        id: "q_0_0",
        text: "What was your very first impression of the other person? Be honest, even if it was completely wrong.",
        placeholder: "Write what genuinely crossed your mind back then...",
        predictionPrompt: "Optional: guess what they might remember as their first impression of you.",
        whisper: "Two answers. One moment.",
        conversationPause: false
      },
      {
        id: "q_0_1",
        text: "What is something about them that surprised you after getting to know them?",
        placeholder: "The detail you didn't see coming at first...",
        predictionPrompt: null,
        whisper: "What surprised us stays with us.",
        conversationPause: false
      }
    ]
  },
  {
    id: "c_1",
    number: "02",
    roman: "Chapter II",
    title: "The Details We Keep",
    theme: "Shared memories.",
    mood: "Nostalgic",
    questions: [
      {
        id: "q_1_0",
        text: "What's one tiny moment with this person that you remember more clearly than they might expect?",
        placeholder: "A small second, a phrase, a laugh, a silence...",
        predictionPrompt: null,
        whisper: "Notice what each of you chose to keep.",
        conversationPause: true
      },
      {
        id: "q_1_1",
        text: "If you could revisit one ordinary day or conversation together, which would it be and why?",
        placeholder: "Doesn't have to be dramatic — ordinary days count most...",
        predictionPrompt: "Optional: predict which ordinary moment they might pick.",
        whisper: "Two memories of the same stretch of time.",
        conversationPause: false
      }
    ]
  },
  {
    id: "c_2",
    number: "03",
    roman: "Chapter III",
    title: "The Mirror",
    theme: "Understanding each other.",
    mood: "Understanding",
    questions: [
      {
        id: "q_2_0",
        text: "What's a quality in the other person that they might underestimate in themselves?",
        placeholder: "Something you see clearly from your side...",
        predictionPrompt: null,
        whisper: "Sometimes someone else holds the clearer mirror.",
        conversationPause: true
      },
      {
        id: "q_2_1",
        text: "What do you think this person understands about you that most people miss?",
        placeholder: "The part of you that doesn't need explaining here...",
        predictionPrompt: null,
        whisper: "Two answers. One quiet recognition.",
        conversationPause: true
      }
    ]
  },
  {
    id: "c_3",
    number: "04",
    roman: "Chapter IV",
    title: "Friendly Allegations",
    theme: "Humour and playful discovery.",
    mood: "Funny",
    questions: [
      {
        id: "q_3_0",
        text: "What's their most predictable behaviour — the thing you could almost set a clock by?",
        placeholder: "Deliver the allegation gently (or not)...",
        predictionPrompt: "Optional: guess what allegation they're filing against you.",
        whisper: "Consider this filed into the permanent record.",
        conversationPause: false
      },
      {
        id: "q_3_1",
        text: "If your connection were a sitcom, what would its recurring argument or running joke be?",
        placeholder: "The episode viewers would always recognize...",
        predictionPrompt: null,
        whisper: "Every good duo has a running bit.",
        conversationPause: false
      }
    ]
  },
  {
    id: "c_4",
    number: "05",
    roman: "Chapter V",
    title: "Under the Surface",
    theme: "Things that are appreciated but not always expressed.",
    mood: "Meaningful",
    questions: [
      {
        id: "q_4_0",
        text: "What's something you appreciate about this connection but don't say often enough?",
        placeholder: "Take your time with this one...",
        predictionPrompt: null,
        whisper: "Some things are worth finally saying out loud.",
        conversationPause: true
      },
      {
        id: "q_4_1",
        text: "When do you feel most comfortable being completely yourself around this person?",
        placeholder: "Describe the feeling, setting, or moment...",
        predictionPrompt: null,
        whisper: "Two versions of feeling at ease.",
        conversationPause: true
      }
    ]
  },
  {
    id: "c_5",
    number: "06",
    roman: "Chapter VI",
    title: "Alternate Universe",
    theme: "Imagination.",
    mood: "Imaginative",
    questions: [
      {
        id: "q_5_0",
        text: "If you two met for the first time in a completely different setting, where would it be?",
        placeholder: "A late train, a rainy bookshop, a strange airport...",
        predictionPrompt: null,
        whisper: "Different doorway, same two people.",
        conversationPause: false
      },
      {
        id: "q_5_1",
        text: "If your shared story had a title, what would you call its current chapter?",
        placeholder: "Write the title you'd put on the page...",
        predictionPrompt: "Optional: guess what title they might give this chapter.",
        whisper: "Two titles for the very same page.",
        conversationPause: false
      }
    ]
  },
  {
    id: "c_6",
    number: "07",
    roman: "Chapter VII",
    title: "The Part We Keep",
    theme: "Looking forward.",
    mood: "Reflective",
    questions: [
      {
        id: "q_6_0",
        text: "What's one thing about the way you connect that you'd like to preserve, even as life changes?",
        placeholder: "The thread you hope stays intact...",
        predictionPrompt: null,
        whisper: "What matters is rarely accidental.",
        conversationPause: true
      },
      {
        id: "q_6_1",
        text: "What's one new thing you'd genuinely like to experience or try together someday?",
        placeholder: "Big or small — something you'd actually want to do...",
        predictionPrompt: null,
        whisper: "The last question. The next beginning.",
        conversationPause: true
      }
    ]
  }
];

export const TOTAL_CHAPTERS = CHAPTERS.length;
export const TOTAL_QUESTIONS = CHAPTERS.reduce((sum, ch) => sum + ch.questions.length, 0);

export const REACTIONS = [
  { id: "felt", label: "Felt that" },
  { id: "laughed", label: "Made me laugh" },
  { id: "surprised", label: "Didn't expect that" },
  { id: "talk", label: "Want to talk more" }
];

export const REFLECTIONS = [
  {
    id: "similar",
    title: "Surprisingly similar",
    sub: "Our answers echoed each other."
  },
  {
    id: "different",
    title: "Quietly different",
    sub: "Both true, seen from different angles."
  },
  {
    id: "revealing",
    title: "Unexpectedly revealing",
    sub: "I noticed something new here."
  }
];

export function getChapter(chapterIndex) {
  return CHAPTERS[chapterIndex] || null;
}

export function getQuestion(chapterIndex, questionIndex) {
  const ch = CHAPTERS[chapterIndex];
  if (!ch) return null;
  return ch.questions[questionIndex] || null;
}

export function getOverallQuestionNumber(chapterIndex, questionIndex) {
  let count = 0;
  for (let i = 0; i < chapterIndex; i++) {
    count += CHAPTERS[i].questions.length;
  }
  return count + questionIndex + 1;
}

export function getNextPosition(chapterIndex, questionIndex) {
  const ch = CHAPTERS[chapterIndex];
  if (!ch) return { done: true };
  if (questionIndex + 1 < ch.questions.length) {
    return {
      done: false,
      chapterIndex,
      questionIndex: questionIndex + 1,
      chapterCompleted: false
    };
  }
  if (chapterIndex + 1 < CHAPTERS.length) {
    return {
      done: false,
      chapterIndex: chapterIndex + 1,
      questionIndex: 0,
      chapterCompleted: true
    };
  }
  return {
    done: true,
    chapterCompleted: true
  };
}
