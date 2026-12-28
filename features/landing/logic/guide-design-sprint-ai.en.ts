import type { Guide } from "./guide-types";

export const designSprintAiGuideEn: Guide = {
  slug: "design-sprint-ai",
  title: "Are Design Sprints Still Relevant with AI? | Idea Boost",
  heading:
    "Are design sprints still relevant with AI? What gets faster, and what stays with the team",
  description:
    "Are design sprints still relevant with AI? AI speeds up prototyping, but the team still decides what to build. People diverge; AI sorts and plans next steps.",
  summary:
    "Yes—but the part that matters has shifted. AI mostly speeds up building the prototype. Choosing which problem to solve and which idea to bet on still has to be done by the team, no matter how many ideas AI can produce. A practical split: people generate ideas silently on their own, AI drafts the grouping of similar ideas and the next steps to test, and the team decides with a vote.",
  keywords: [
    "design sprints still relevant ai",
    "design sprint ai",
    "ai killed design sprints",
  ],
  datePublished: "2026-12-05",
  dateModified: "2026-12-05",
  sections: [
    {
      id: "question",
      heading: "Did AI make design sprints obsolete?",
      blocks: [
        {
          kind: "paragraph",
          text: "A design sprint is a five-day process for answering a big question before you invest in building. Jake Knapp began running sprints at Google in 2010 and brought them to GV in 2012. Monday you map the problem, Tuesday everyone sketches solutions alone, Wednesday you decide, Thursday you build a prototype, and Friday you test it with real users.",
        },
        {
          kind: "paragraph",
          text: "Now that AI can generate screens and working prototypes in little time, people argue that a full day of prototyping is no longer needed. For Thursday, that is fair. But the sprint was never only about slow building. It was about teams that keep talking without deciding what to build—and that problem remains even when AI can suggest ideas.",
        },
      ],
    },
    {
      id: "what-changes",
      heading: "What AI changes, and what stays",
      blocks: [
        {
          kind: "table",
          caption: "Design sprint stages and AI",
          head: ["Stage", "What AI changes", "What stays with the team"],
          rows: [
            [
              "Map the problem (Mon)",
              "Faster first drafts of grouping interview notes and sticky notes",
              "Choosing which problem to solve and who it is for",
            ],
            [
              "Sketch (Tue)",
              "Adds angles and expands the number of ideas",
              "Ideas grounded in your own experience and what you saw in the field",
            ],
            [
              "Decide (Wed)",
              "Helps lay out comparisons and trade-offs",
              "Betting on one idea and getting everyone behind it",
            ],
            [
              "Prototype (Thu)",
              "Builds screens and working prototypes quickly",
              "Deciding what the prototype needs to answer",
            ],
            [
              "Test (Fri)",
              "Helps draft interview questions and summarize results",
              "Watching real users react—AI cannot stand in for them",
            ],
          ],
        },
        {
          kind: "paragraph",
          text: "When prototypes get cheap, you can build more options, so deciding which one to build matters more, not less. AI can line up ideas, but only the team can decide what it is accountable for and where to spend its time.",
        },
      ],
    },
    {
      id: "split",
      heading: "People diverge, AI sorts and plans, the team decides",
      blocks: [
        {
          kind: "paragraph",
          text: "When you run a short sprint with AI, splitting the roles like this keeps AI's speed while preserving a decision the team owns.",
        },
        {
          kind: "list",
          ordered: true,
          items: [
            "Diverge—people: everyone writes sticky notes silently on their own. Research has found that people working separately and pooling ideas produce more than a group talking them through (Diehl & Stroebe, 1987). Seeing AI's ideas first can pull everyone toward them, so bring AI in only after you have written yours.",
            "Sort—AI: have AI draft groups of similar notes, then adjust them by hand.",
            "Decide—the team: vote without seeing others' votes, and pick one.",
            "Next step—AI: have AI draft what to test first and how. This is also where AI makes prototyping fast.",
            "Validate—people: show it to real users and watch how they react.",
          ],
        },
      ],
    },
    {
      id: "short",
      heading: "If you cannot spare five days",
      blocks: [
        {
          kind: "paragraph",
          text: "Student teams and hackathon teams rarely have five full days. With AI speeding up prototyping, it is easier than ever to compress Monday to Wednesday—up to choosing one idea—into a few hours and spend the time you save on building and testing. Even when compressed, keep the solo thinking time, frame a question before generating ideas, and vote before you discuss.",
        },
        {
          kind: "paragraph",
          text: "The one-day guide covers a time plan for a compressed sprint, and the hackathon guide covers running it at a hackathon.",
        },
      ],
    },
    {
      id: "idea-boost",
      heading: "How Idea Boost splits the work",
      blocks: [
        {
          kind: "paragraph",
          text: "Idea Boost is a web app that takes a team from problems to a question to one idea. It is built to run the part of a design sprint up to choosing an idea with the split above.",
        },
        {
          kind: "list",
          items: [
            "Diverge: everyone writes on private sticky notes that only they can see, then shares them.",
            "Sort: in the step for organizing problems, pressing “Group with AI” groups the shared notes by similarity. People can move notes to fix the grouping, or undo it.",
            "Decide: vote without seeing others' votes, and pick one.",
            "Next step: on the results page of a finished room, AI can draft a research plan for what to check first, plus request prompts for interview questions or screen drafts.",
          ],
        },
        {
          kind: "paragraph",
          text: "For the steps above, shared note text, decisions, and the audience and situation your team enters as research context are sent to AI. In a room with only one person, notes that are not yet shared are also sent, to generate questions that help you write. Names are never sent. The security page (in Japanese) lists every case.",
        },
      ],
    },
  ],
  faq: [
    {
      question: "Do we still need design sprints now that we have AI?",
      answer:
        "AI has made prototyping much faster, but the team still has to decide which problem to solve and which idea to bet on. Instead of insisting on five days, shorten the part up to the decision and use AI for prototyping and planning tests.",
    },
    {
      question: "Can we let AI generate the ideas from the start?",
      answer:
        "You can, but seeing AI's ideas first can pull everyone's ideas toward them. Have each person write their own ideas first, then use AI to add angles, so you keep the ideas that come from the team's own experience.",
    },
    {
      question: "Which part of a design sprint does AI speed up most?",
      answer:
        "Thursday's prototype. AI can produce screens and working prototypes quickly, so you no longer need a full day for it and can spend that time testing with users.",
    },
  ],
  sources: [
    { label: "GV — The Design Sprint", url: "https://www.gv.com/sprint/" },
    {
      label: "Google — Design Sprint Kit",
      url: "https://designsprintkit.withgoogle.com/",
    },
    {
      label: "Diehl & Stroebe (1987) Productivity loss in brainstorming groups",
      url: "https://doi.org/10.1037/0022-3514.53.3.497",
    },
  ],
  related: [
    "design-sprint",
    "design-sprint-one-day",
    "design-sprint-hackathon",
    "brainstorming-participation",
    "idea-voting",
  ],
};
