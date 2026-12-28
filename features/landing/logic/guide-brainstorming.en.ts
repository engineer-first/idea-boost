import type { Guide } from "./guide-types";

const DIEHL_STROEBE = {
  label: "Diehl & Stroebe (1987) Productivity loss in brainstorming groups",
  url: "https://doi.org/10.1037/0022-3514.53.3.497",
};

export const brainstormingGuideEn: Guide = {
  slug: "brainstorming",
  title: "How to Run a Brainstorming Session That Works | Idea Boost",
  heading: "How to run a brainstorming session: write silently, then talk",
  description:
    "How to run a brainstorming session that gets more ideas: the four rules, why talking out loud reduces ideas, and a write-first process for everyone.",
  summary:
    "Brainstorming is a group technique for generating many ideas without criticism. But research shows that when groups brainstorm out loud, waiting for a turn to speak reduces the number of ideas. To run a session that works, have everyone write ideas silently first, then share in turns and build on each other's ideas.",
  keywords: [
    "how to run a brainstorming session",
    "brainstorming rules",
    "brainwriting",
  ],
  datePublished: "2026-11-28",
  dateModified: "2026-12-10",
  sections: [
    {
      id: "rules",
      heading: "The four rules of brainstorming",
      blocks: [
        {
          kind: "paragraph",
          text: "Advertising executive Alex Osborn popularized brainstorming in books such as Applied Imagination (1953). His four rules are still the standard:",
        },
        {
          kind: "list",
          items: [
            "Defer judgment: do not evaluate ideas until the session is over",
            "Go for quantity: the more ideas, the better the odds of a good one",
            "Welcome wild ideas: unusual ideas are encouraged",
            "Combine and improve: build on other people's ideas",
          ],
        },
      ],
    },
    {
      id: "why-fail",
      heading: "Why brainstorming out loud underperforms",
      blocks: [
        {
          kind: "paragraph",
          text: "Even when groups follow the rules, a meta-analysis of many studies found that groups brainstorming out loud produce fewer ideas than the same number of people working alone and pooling their ideas (Mullen, Johnson & Salas, 1991).",
        },
        {
          kind: "list",
          items: [
            "Production blocking: while someone else is talking, you cannot speak, and you forget ideas while you wait. Diehl & Stroebe (1987) showed this is the main reason ideas are lost.",
          ],
        },
        {
          kind: "paragraph",
          text: "People also say that participants hold back ideas they fear will sound silly, and that groups drift toward the first or loudest idea.",
        },
      ],
    },
    {
      id: "steps",
      heading: "A write-first brainstorming session, step by step",
      blocks: [
        {
          kind: "list",
          ordered: true,
          items: [
            "Turn the topic into a “How might we…?” question and put it where everyone can see it.",
            "Without talking, everyone writes ideas on sticky notes, one idea per note. Use a timer and do not judge.",
            "Go around the group: each person shares their notes and explains them. Questions are fine; criticism is not.",
            "Build on what was shared: combine ideas or come at them from a new angle.",
          ],
        },
        {
          kind: "paragraph",
          text: "The silent writing step is close to brainwriting, where people generate ideas on paper instead of out loud. Everyone writes at the same time, so nobody waits for a turn, and quieter people contribute as much as anyone.",
        },
      ],
    },
    {
      id: "tips",
      heading: "Brainstorming techniques for when ideas dry up",
      blocks: [
        {
          kind: "list",
          items: [
            "Ask a question: “How might we…?” is easier to answer than “Any ideas?”",
            "Change the angle: a different situation? a different person? the opposite? how does another industry handle it?",
            "Add a constraint: “with no budget” or “without a phone” forces new directions",
            "Use a timer: short, timed rounds help people write before they second-guess",
          ],
        },
      ],
    },
    {
      id: "next",
      heading: "After the brainstorming session",
      blocks: [
        {
          kind: "paragraph",
          text: "Once ideas are out, narrow them down before debating them: have everyone vote without seeing other votes. The dot voting guide explains how.",
        },
      ],
    },
  ],
  faq: [
    {
      question: "How do you run a brainstorming session?",
      answer:
        "Turn the topic into a “How might we…?” question, have everyone write ideas silently on sticky notes (one idea per note), then share in turns and build on each other's ideas. Writing before talking removes waiting for a turn, so everyone's ideas get out. Idea Boost has this write-alone-then-share flow and timers built in.",
    },
    {
      question: "What are the rules of brainstorming?",
      answer:
        "The basics are Alex Osborn's four rules: defer judgment, welcome wild ideas, go for quantity, and combine and improve on others' ideas. All four exist to separate generating ideas from judging them. Online, giving everyone silent writing time first makes them easier to keep.",
    },
    {
      question: "How many people should be in a brainstorming session?",
      answer:
        "There is no fixed number. With a silent writing step, larger groups still avoid waiting for turns and everyone's ideas get out.",
    },
    {
      question: "Can you brainstorm online?",
      answer:
        "Yes. Use a tool with shared sticky notes: write on your own screen, then share in turns. In Idea Boost, sticky notes stay visible only to you until you share them, which makes silent writing easy.",
    },
    {
      question: "What is brainwriting?",
      answer:
        "A method where people write ideas instead of saying them. Sheets are passed around and each person adds to the previous ideas. Its strength is that everyone can think at the same time.",
    },
  ],
  sources: [
    {
      label:
        "Mullen, Johnson & Salas (1991) Productivity Loss in Brainstorming Groups: A Meta-Analytic Integration",
      url: "https://doi.org/10.1207/s15324834basp1201_1",
    },
    DIEHL_STROEBE,
    {
      label:
        "Osborn, A. F. Applied Imagination (1957 edition, Internet Archive)",
      url: "https://archive.org/details/appliedimaginati00osbo",
    },
  ],
  howTo: { sectionId: "steps" },
  related: [
    "idea-voting",
    "how-might-we",
    "hackathon-idea",
    "brainstorming-rules",
    "kj-method-online",
    "brainstorming-alone",
    "online-brainstorming-tools",
    "brainstorming-participation",
  ],
};
