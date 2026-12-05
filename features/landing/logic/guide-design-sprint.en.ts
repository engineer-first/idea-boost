import type { Guide } from "./guide-types";

const GV_SPRINT = {
  label: "GV — The Design Sprint",
  url: "https://www.gv.com/sprint/",
};

export const designSprintGuideEn: Guide = {
  slug: "design-sprint",
  title:
    "How to Run a Design Sprint: 5-Day Agenda & Short Version | Idea Boost",
  heading: "How to run a design sprint: the 5-day plan and a shorter version",
  description:
    "How to run a design sprint: the 5-day agenda, team roles (Decider, Facilitator), what to do each day, and what to keep when you run a shorter sprint.",
  summary:
    "A design sprint is a five-day process that Jake Knapp started at Google and refined at GV. Monday you map the problem and pick a target, Tuesday you sketch solutions, Wednesday you decide, Thursday you build a prototype, and Friday you test it with five users. If you cannot spare five days, you can compress the part up to choosing one idea (Monday to Wednesday) as long as you keep solo thinking time, frame a question before ideas, and vote before you discuss.",
  keywords: [
    "how to run a design sprint",
    "design sprint agenda",
    "design sprint roles",
  ],
  datePublished: "2026-11-28",
  dateModified: "2026-11-28",
  sections: [
    {
      id: "what",
      heading: "What is a design sprint?",
      blocks: [
        {
          kind: "paragraph",
          text: "A design sprint is a way to answer a big question in five days, before you invest in building. Jake Knapp started it at Google in 2010 and, from 2012, refined it at GV (Google Ventures) with many startups.",
        },
        {
          kind: "paragraph",
          text: "Its signature is alternating between working alone and deciding together, instead of open-ended discussion. Ending with real user reactions keeps the team from building on assumptions.",
        },
      ],
    },
    {
      id: "team",
      heading: "Design sprint team size and roles",
      blocks: [
        {
          kind: "list",
          items: [
            "Seven people or fewer, from different backgrounds: people who know the problem and people who will build the solution.",
            "Decider: makes the final call when the team is split. Usually the team lead or the person responsible for the problem.",
            "Facilitator: manages time and keeps the conversation moving.",
          ],
        },
      ],
    },
    {
      id: "five-days",
      heading: "The 5-day design sprint agenda",
      blocks: [
        {
          kind: "table",
          caption: "The five days of a design sprint",
          head: ["Day", "What happens"],
          rows: [
            [
              "Monday",
              "Agree on a long-term goal and map the problem. Interview experts, capture “How might we” notes, and choose a target",
            ],
            [
              "Tuesday",
              "Review existing ideas for inspiration, then each person sketches a solution",
            ],
            [
              "Wednesday",
              "Critique the sketches, decide which to bet on, and turn it into a storyboard",
            ],
            ["Thursday", "Build a realistic-looking prototype in one day"],
            [
              "Friday",
              "Have five target customers try the prototype and watch their reactions",
            ],
          ],
        },
      ],
    },
    {
      id: "short",
      heading: "Running a shorter design sprint up to the decision",
      blocks: [
        {
          kind: "paragraph",
          text: "Student teams and hackathon teams rarely have five full days. One option is to take only the part before prototyping (Monday to Wednesday) and compress it into problem → question → ideas → vote. The hackathon guide covers timing for each stage.",
        },
        {
          kind: "table",
          caption: "Original agenda versus the short version",
          head: ["Original sprint", "Short version"],
          rows: [
            [
              "Monday: understand the goal and problem, write HMW notes, choose a target",
              "List problems and turn one into a “How might we…?” question",
            ],
            [
              "Tuesday: review existing ideas, sketch solutions individually",
              "Write ideas alone, then share and build on them",
            ],
            [
              "Wednesday: critique and decide what to bet on",
              "Vote without seeing others' votes, then discuss and choose one",
            ],
          ],
        },
      ],
    },
    {
      id: "keep",
      heading: "Three things to keep in any short sprint",
      blocks: [
        {
          kind: "list",
          ordered: true,
          items: [
            "Protect solo thinking time. Brainstorming out loud pulls everyone toward the first idea spoken. At each stage, write in silence first, then share.",
            "Frame the question before ideas. Turning the problem into a “How might we…?” question gives everyone the same yardstick for comparing ideas.",
            "Vote before you discuss. Seeing others' votes sways people. Vote all at once, then use the result as input for the discussion.",
          ],
        },
      ],
    },
    {
      id: "after",
      heading: "What to do after the decision",
      blocks: [
        {
          kind: "paragraph",
          text: "A short sprint skips expert interviews, prototyping, and user testing. The idea you choose is a hypothesis: “this could solve the problem.” Before building in earnest, show paper screens or a quick prototype to a few people to check that it really helps. That gets you closer to the original Thursday and Friday.",
        },
      ],
    },
  ],
  faq: [
    {
      question: "Is a design sprint still useful if we cannot spend five days?",
      answer:
        "The full format with prototyping and testing takes five days, but the core principles of solo thinking, framing the question first, and voting before discussing work in much shorter sessions.",
    },
    {
      question: "Do we need a facilitator?",
      answer:
        "A classic design sprint has a facilitator lead the team. Without one, write each stage's task and time limit where everyone can see them. Idea Boost guides each step on screen with timers.",
    },
    {
      question: "Can we use a design sprint in class or at a hackathon?",
      answer:
        "Yes. It suits the moment at the start of a team project or hackathon when you decide what to build. If there is a theme, keep the problems you list inside it.",
    },
  ],
  sources: [
    GV_SPRINT,
    {
      label: "Character — The Design Sprint guide (by the authors of “Sprint”)",
      url: "https://www.character.vc/guide/design-sprint",
    },
    {
      label: "Google — Design Sprint Kit",
      url: "https://designsprintkit.withgoogle.com/",
    },
  ],
  related: [
    "how-might-we",
    "hackathon-idea",
    "idea-voting",
    "brainstorming",
    "design-sprint-one-day",
    "crazy-8s",
    "design-sprint-ai",
  ],
};
