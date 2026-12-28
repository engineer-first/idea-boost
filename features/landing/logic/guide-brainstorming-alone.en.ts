import type { Guide } from "./guide-types";
import { IDEA_BOOST_FACTS } from "./idea-boost-facts";

const FACTS = IDEA_BOOST_FACTS.en;

export const brainstormingAloneGuideEn: Guide = {
  slug: "brainstorming-alone",
  title: "Brainstorming Alone: How to Brainstorm by Yourself | Idea Boost",
  heading: "How to brainstorm alone: five steps to generate ideas and pick one",
  description:
    "Brainstorming alone: frame one question, write against a timer, switch angles, step away, then choose. Plus a free tool that works solo without an account.",
  summary:
    "To brainstorm alone: (1) write the problem as one “How might we…?” question, (2) set a timer for about 10 minutes and write ideas without judging them, (3) switch angles and write again, (4) take a break before you review, and (5) pick one idea against criteria you set in advance. The key is to separate generating from choosing. Working alone removes waiting for your turn and worrying about others' reactions, but makes it harder to escape your own assumptions, so you change angles on purpose.",
  keywords: [
    "brainstorming alone",
    "how to brainstorm by yourself",
    "solo brainstorming",
  ],
  datePublished: "2026-12-05",
  dateModified: "2026-12-28",
  howTo: { sectionId: "steps", totalTime: "PT45M" },
  sections: [
    {
      id: "why",
      heading: "Yes, you can brainstorm alone",
      blocks: [
        {
          kind: "paragraph",
          text: "Brainstorming—generating many ideas without criticism—became popular as a group technique. Yet research has repeatedly found that the same number of people working separately and pooling their ideas produce more ideas than a group talking them through (Diehl & Stroebe, 1987; Mullen, Johnson & Salas, 1991). Alone, you never forget an idea while waiting to speak, and you never hold one back because of how others might react.",
        },
        {
          kind: "paragraph",
          text: "So generating ideas works fine on your own. The weakness of solo brainstorming is that nobody builds on your ideas, so they tend to stay inside your usual way of thinking. The steps below offset that with deliberate changes of angle and a pause before you choose.",
        },
        {
          kind: "table",
          caption: "Solo vs. group brainstorming",
          head: ["Aspect", "Alone", "Group"],
          rows: [
            [
              "Good for",
              "Volume, sorting your own thoughts, capturing sparks",
              "Different perspectives, building on others, deciding together",
            ],
            [
              "Common pitfalls",
              "Stuck in your own assumptions, going easy on your favorites",
              "Drifting toward the loudest voice, forgetting ideas while waiting",
            ],
            [
              "How to offset",
              "Rewrite from new angles, review after a break, set criteria first",
              "Write silently before sharing, vote without seeing others' votes",
            ],
          ],
        },
      ],
    },
    {
      id: "idea-boost",
      heading:
        "A free brainstorming tool that works for one person: Idea Boost",
      blocks: [
        {
          kind: "paragraph",
          text: "Idea Boost is a web app for teams that goes from problems to a question to one idea, but it also works with just one person in the room. Create a room, start without inviting anyone, and follow the on-screen guide and timers: write problems, turn one into a question, write solutions, compare them on a value vs. ease map, and vote to pick one.",
        },
        {
          kind: "paragraph",
          text: "When the timer runs out, a notice appears before the next step so you can hold it if you need more time. Because the app keeps generating and choosing in separate steps, you avoid judging ideas while you write them.",
        },
        {
          kind: "table",
          caption: "What to check before using Idea Boost alone",
          head: ["Question", "Idea Boost"],
          rows: [
            FACTS.price,
            FACTS.signUp,
            [
              "People",
              "Starts with one. Share the invite code to add others partway through, up to 20 people in a room",
            ],
            [
              "Process",
              "Steps and timers for writing, comparing, voting, and deciding are built in",
            ],
          ],
        },
        {
          kind: "paragraph",
          text: "If you only want to jot down a few thoughts, paper or a notes app is quicker to start.",
        },
      ],
    },
    {
      id: "steps",
      heading: "Five steps to brainstorm by yourself (about 45 minutes)",
      blocks: [
        {
          kind: "paragraph",
          text: "All you need is paper and sticky notes (or a notes app) and a timer. Treat the times as a guide and stretch or shrink them to fit the problem.",
        },
        {
          kind: "list",
          ordered: true,
          items: [
            "Write the problem as one “How might we…?” question (5 min). Name who has the problem and in what situation.",
            "Set a 10-minute timer and write one idea per note without judging them (10 min). Aim for at least 10.",
            "Switch angles and write again (10 min). Ask yourself prompts like “What if we did the opposite?”, “What if it had to cost nothing?”, or “What if this were for someone else?”",
            "Take a break, then come back and review (10 min). Cluster similar ideas and fill in directions you missed.",
            "Pick one idea using criteria you set beforehand (10 min). Write one line on why, and what you need to check next.",
          ],
        },
      ],
    },
    {
      id: "question",
      heading: "Step 1: Turn the topic into one question",
      blocks: [
        {
          kind: "paragraph",
          text: "Starting from a broad topic like “come up with a new app” makes it easy to stall. Picture who is struggling and when, then rewrite the topic as a “How might we…?” question before you write any ideas.",
        },
        {
          kind: "example",
          label: "Example",
          items: [
            {
              label: "Topic",
              text: "Get more new members for our student club",
            },
            {
              label: "Question",
              text: "How might we make it easy for first-year students to drop in on a club activity?",
            },
          ],
        },
      ],
    },
    {
      id: "angles",
      heading: "Step 3: Prompts to stretch your ideas when you're alone",
      blocks: [
        {
          kind: "paragraph",
          text: "When your ideas start to look alike, keep the question and change only the angle. Instead of building on a teammate's idea, run through prompts like these one at a time.",
        },
        {
          kind: "list",
          items: [
            "Reverse it: remove instead of add; go to them instead of making them come to you.",
            "Remove a resource: what if you had no money, no time, or no help?",
            "Change the person: what would a child, an older adult, a first-timer, or an expert want?",
            "Change the moment: in the morning, on the move, on a rainy day, online?",
            "Borrow from another field: how would a restaurant, a game, a hospital, or a library do it?",
            "Exaggerate: ten times the scale, every day, for everyone?",
          ],
        },
        {
          kind: "paragraph",
          text: "Crazy 8s—folding a sheet into eight panels and sketching one idea per minute—also works well alone. The timer keeps you moving to the next idea instead of polishing the last one.",
        },
      ],
    },
    {
      id: "choose",
      heading: "Steps 4 and 5: Step away, then choose with criteria",
      blocks: [
        {
          kind: "paragraph",
          text: "Right after writing, every idea looks good because it is yours. A break, a walk, or—if your deadline allows—a night's sleep gives you enough distance to compare them fairly.",
        },
        {
          kind: "paragraph",
          text: "Decide your criteria before you look at the ideas. For example, rate each idea high, medium, or low on “value to the person with the problem” and “can I build it with the time and skills I have?” When in doubt, start with ideas that score high on both.",
        },
        {
          kind: "list",
          items: [
            "Write down the shakiest assumption behind your chosen idea (e.g., first-years look for clubs on social media).",
            "Note who you could ask, or what you could look at, to check it.",
            "Keep the ideas you didn't pick. If the assumption turns out wrong, they are your next candidates.",
          ],
        },
      ],
    },
  ],
  faq: [
    {
      question: "How do you brainstorm by yourself?",
      answer:
        "Write the problem as one “How might we…?” question, set a timer for about 10 minutes, and write ideas without judging them; then switch angles and write again. Take a break before reviewing, and pick one idea against criteria you set in advance. The key is to separate generating from choosing.",
    },
    {
      question: "Can you brainstorm by yourself?",
      answer:
        "Yes. Research shows people working separately generate more ideas than groups talking them through. When you work alone, offset your blind spots by rewriting from new angles and by choosing only after a break, using criteria set in advance.",
    },
    {
      question: "How long should a solo brainstorming session be?",
      answer:
        "Keep each writing round to about 10 minutes, do a second round from a new angle, and add time to review and choose: around 45 minutes in total. Short rounds with a break in between help you see your ideas with fresh eyes.",
    },
    {
      question:
        "My ideas all look the same when I brainstorm alone. What should I do?",
      answer:
        "Keep the question and apply one prompt at a time—“reverse it,” “for someone else,” “with no budget”—then write again. Once you've picked an idea, show it to one or two people; they will spot assumptions you can't see.",
    },
    {
      question: "How is this different from brainstorming with an AI chatbot?",
      answer:
        "AI is useful for widening ideas or suggesting angles you missed. This process separates framing the question, generating, and choosing, so if you ask an AI for ideas, decide the question and your selection criteria yourself first.",
    },
  ],
  sources: [
    {
      label: "Diehl & Stroebe (1987) Productivity loss in brainstorming groups",
      url: "https://doi.org/10.1037/0022-3514.53.3.497",
    },
    {
      label:
        "Mullen, Johnson & Salas (1991) Productivity Loss in Brainstorming Groups: A Meta-Analytic Integration",
      url: "https://doi.org/10.1207/s15324834basp1201_1",
    },
    {
      label: "IDEO Design Kit — How Might We",
      url: "https://www.designkit.org/methods/how-might-we.html",
    },
    {
      label: "Google Design Sprint Kit — Crazy 8's",
      url: "https://designsprintkit.withgoogle.com/methodology/phase3-sketch/crazy-8s",
    },
  ],
  related: [
    "brainstorming",
    "online-brainstorming-tools",
    "brainstorming-rules",
    "crazy-8s",
    "how-might-we",
    "idea-evaluation",
  ],
};
