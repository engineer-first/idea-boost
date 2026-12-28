import { IDEA_BOOST_FACTS } from "./guide-idea-boost-facts";
import type { Guide } from "./guide-types";

const FACTS = IDEA_BOOST_FACTS.en;

export const designSprintOneDayGuideEn: Guide = {
  slug: "design-sprint-one-day",
  title:
    "One-Day Design Sprint: Agendas for 1 Day, 3 Hours, 90 Min | Idea Boost",
  heading:
    "How to run a one-day design sprint: agendas for a full day, three hours, and 90 minutes",
  description:
    "A one day design sprint agenda for first-time teams, with 3-hour and 90-minute versions: what to cut from 5 days, plus a free tool if you lack a facilitator.",
  summary:
    "A one-day design sprint compresses the five-day GV sprint—understand, sketch, decide, prototype, test—into a single day of about six and a half hours plus lunch, with a paper prototype shown to three to five people. A three-hour version gets you to a decision and a paper prototype; a 90-minute version gets a team from a question to one chosen idea. The sprint's creators recommend five days, so treat shorter versions as lightweight adaptations with shallower expert input and user testing.",
  keywords: [
    "one day design sprint",
    "design sprint agenda",
    "mini design sprint",
  ],
  datePublished: "2026-12-03",
  dateModified: "2026-12-28",
  howTo: { sectionId: "one-day", totalTime: "PT6H30M" },
  sections: [
    {
      id: "premise",
      heading: "Before you shorten a design sprint",
      blocks: [
        {
          kind: "paragraph",
          text: "GV's design sprint runs five days: map the problem and pick a target on Monday, sketch on Tuesday, decide on Wednesday, prototype on Thursday, and test with five users on Friday. Asked whether five days are really needed, creators Jake Knapp and John Zeratsky say yes, adding that experienced teams may be able to go faster.",
        },
        {
          kind: "paragraph",
          text: "The agendas below shrink each day so company teams, students, and hackathons without five days to spare can run the whole arc. They are not an official format—use them as lightweight adaptations that keep the sprint's order and principles.",
        },
        {
          kind: "table",
          caption: "What to keep and cut in shorter sprints",
          head: ["Five-day activity", "One day", "Three hours", "90 minutes"],
          rows: [
            [
              "Map and target (Mon)",
              "Keep, shorter",
              "Keep, shorter",
              "Pick one question",
            ],
            [
              "Ask the experts (Mon)",
              "10 min with a teammate who knows the area",
              "Cut",
              "Cut",
            ],
            ["Sketch (Tue)", "Keep", "Keep", "Notes only"],
            [
              "Decide and storyboard (Wed)",
              "Keep",
              "Keep, short storyboard",
              "Vote and decide",
            ],
            [
              "Prototype (Thu)",
              "Paper prototype",
              "Quick paper prototype",
              "Cut",
            ],
            ["Test (Fri)", "Show 3–5 people", "Cut (test later)", "Cut"],
          ],
        },
      ],
    },
    {
      id: "idea-boost",
      heading: "A free tool for teams without an experienced facilitator",
      blocks: [
        {
          kind: "paragraph",
          text: "Idea Boost is a web app that walks a team through picking a problem, turning it into a “How might we…?” question, writing ideas, and voting for one. On-screen guides and timers cover the deciding part, which is what the 90-minute version below does.",
        },
        {
          kind: "table",
          caption: "What to check before using Idea Boost",
          head: ["Question", "Idea Boost"],
          rows: [
            FACTS.price,
            FACTS.signUp,
            FACTS.people,
            FACTS.voting,
            FACTS.process,
            [
              "Time",
              "Default timers add up to 84 minutes. Before you start, you can remove steps or change their length",
            ],
          ],
        },
        {
          kind: "paragraph",
          text: "It has no steps for sketching, prototyping, or user testing, so it cannot run a full one-day sprint on its own. To draw and compare three-panel sketches, use paper or an online whiteboard.",
        },
      ],
    },
    {
      id: "one-day",
      heading: "One-day design sprint agenda (9:30–5:00)",
      blocks: [
        {
          kind: "paragraph",
          text: "An example with a one-hour lunch. Line up three to five testers (another team, passing students, friends) the day before.",
        },
        {
          kind: "table",
          caption: "One-day design sprint agenda",
          head: ["Time", "Sprint day", "What to do"],
          rows: [
            [
              "9:30–10:15",
              "Mon: goal and map",
              "Write a one-sentence long-term goal and sketch how a user gets there",
            ],
            [
              "10:15–10:45",
              "Mon: HMWs and target",
              "Everyone writes “How might we…?” notes; vote to pick one target",
            ],
            [
              "10:45–11:45",
              "Tue: sketch",
              "Look at similar products (10 min), silent notes and ideas (20 min), Crazy 8s (8 min), three-panel sketch (20 min)",
            ],
            [
              "11:45–12:30",
              "Wed: decide",
              "Post sketches, dot what you like silently, hear explanations, vote without seeing others' votes; the decider picks one",
            ],
            ["12:30–1:30", "", "Lunch"],
            [
              "1:30–2:00",
              "Wed: storyboard",
              "Storyboard the chosen idea in six to eight frames, from first screen to last",
            ],
            [
              "2:00–3:30",
              "Thu: prototype",
              "Build a clickable paper or slide prototype; split into makers and an interview-question writer",
            ],
            [
              "3:30–4:30",
              "Fri: test",
              "Ten minutes per tester; the rest of the team observes silently and takes notes",
            ],
            [
              "4:30–5:00",
              "Fri: wrap-up",
              "Collect what worked and where people got stuck; decide what to build or test next",
            ],
          ],
        },
        {
          kind: "list",
          ordered: true,
          items: [
            "Set a one-sentence goal and map the user's path (45 min).",
            "Turn problems into “How might we…?” questions and pick one target (30 min).",
            "Write ideas silently, expand them with Crazy 8s, and draw a three-panel sketch (60 min).",
            "Compare sketches, vote, and choose one (45 min).",
            "Storyboard the idea and build a paper prototype (2 hours).",
            "Show the prototype to three to five people and record reactions (60 min).",
            "Review and decide what to build or test next (30 min).",
          ],
        },
      ],
    },
    {
      id: "three-hours",
      heading: "Three-hour design sprint agenda",
      blocks: [
        {
          kind: "paragraph",
          text: "For a double class period or the first afternoon of a hackathon: decide what to build and rough out its shape. User testing is postponed.",
        },
        {
          kind: "table",
          caption: "Three-hour design sprint agenda",
          head: ["Time", "What to do"],
          rows: [
            ["0:00–0:20", "Write the goal and sketch the user's path"],
            ["0:20–0:45", "Write HMW questions and vote on one"],
            [
              "0:45–1:25",
              "Silent ideas (15 min), Crazy 8s (8 min), three-panel sketch (15 min)",
            ],
            [
              "1:25–1:55",
              "Review sketches, vote without seeing others' votes, choose one",
            ],
            ["1:55–2:05", "Break"],
            ["2:05–2:45", "Storyboard and paper prototype"],
            [
              "2:45–3:00",
              "Walk through the prototype as a team and decide what to test next",
            ],
          ],
        },
      ],
    },
    {
      id: "ninety-minutes",
      heading: "90-minute mini design sprint",
      blocks: [
        {
          kind: "paragraph",
          text: "Fits one class period and covers only the decide-what-to-build part of a sprint—no prototype or testing.",
        },
        {
          kind: "table",
          caption: "90-minute mini design sprint agenda",
          head: ["Time", "What to do"],
          rows: [
            ["0:00–0:10", "Explain the topic and process"],
            ["0:10–0:25", "Write problems silently on notes, then share"],
            ["0:25–0:40", "Turn problems into HMW questions and vote on one"],
            ["0:40–1:00", "Write ideas silently (Crazy 8s works), then share"],
            [
              "1:00–1:15",
              "Vote without seeing others' votes, discuss, and choose one",
            ],
            ["1:15–1:30", "Draw the chosen idea on one page and present it"],
          ],
        },
      ],
    },
    {
      id: "tips",
      heading: "Tips for compressed sprints",
      blocks: [
        {
          kind: "list",
          items: [
            "Name a decider up front to break ties quickly.",
            "Appoint a timekeeper. Every overrun eats into prototyping and testing.",
            "Write silently before every discussion; short sessions drift toward the loudest voice.",
            "Paper prototypes are enough. Aim for something people can react to, not polish.",
            "During tests, don't answer questions—note where people get stuck.",
          ],
        },
      ],
    },
  ],
  faq: [
    {
      question: "Can you run a design sprint in one day?",
      answer:
        "Yes, if you keep the five-day order—understand, sketch, decide, prototype, test—and shrink each step; it takes about six and a half hours plus lunch. The creators still recommend five days, so expect shallower expert input and testing.",
    },
    {
      question: "What is the biggest difference from the five-day sprint?",
      answer:
        "Prototype and test depth. The five-day sprint spends a full day on a realistic prototype and tests it one-on-one with five target users. A one-day version shows a paper prototype briefly to three to five people.",
    },
    {
      question: "Which agenda works best for a hackathon?",
      answer:
        "For a one- or two-day hackathon, run the three-hour version at the start to decide what to build, then start coding. Use your demo rehearsal as a stand-in for testing.",
    },
    {
      question: "How many people should be on a sprint team?",
      answer:
        "GV recommends seven or fewer. In class, split into teams of four to six and run the agenda in parallel.",
    },
  ],
  sources: [
    { label: "GV — The Design Sprint", url: "https://www.gv.com/sprint/" },
    {
      label:
        "Jake Knapp, John Zeratsky — Design Sprint: How to solve big problems and test new ideas in just five days (Character)",
      url: "https://www.character.vc/guide/design-sprint",
    },
    {
      label: "Google Design Sprint Kit",
      url: "https://designsprintkit.withgoogle.com/",
    },
  ],
  related: [
    "design-sprint",
    "crazy-8s",
    "hackathon-idea",
    "how-might-we",
    "idea-voting",
    "design-sprint-hackathon",
    "design-sprint-ai",
  ],
};
