import { IDEA_BOOST_FACTS } from "./guide-idea-boost-facts";
import type { Guide } from "./guide-types";

const FACTS = IDEA_BOOST_FACTS.en;

export const designSprintHackathonGuideEn: Guide = {
  slug: "design-sprint-hackathon",
  title: "Design Sprint Hackathon: A 24- or 48-Hour Plan | Idea Boost",
  heading:
    "How to use a design sprint in a hackathon: a 24- and 48-hour plan from problem to tested demo",
  description:
    "Run a design sprint hackathon without a facilitator: 24- and 48-hour plans from problem to tested demo, team roles, and a free tool for choosing the idea.",
  summary:
    "A design sprint fits a hackathon when you use its order—understand, sketch, decide, prototype, test—as the skeleton of the event and swap the paper prototype for working code. Spend the first two to three hours mapping the problem, sketching alone, and having one decider pick a solution. Then build only the path you will demo, and show it to three to five people before the final presentation. The test is the step teams most often skip, and it is what turns a demo into evidence.",
  keywords: [
    "design sprint hackathon",
    "hackathon design sprint",
    "design thinking hackathon",
  ],
  datePublished: "2026-12-05",
  dateModified: "2026-12-28",
  howTo: { sectionId: "plan-24", totalTime: "PT24H" },
  sections: [
    {
      id: "fit",
      heading: "How a design sprint and a hackathon fit together",
      blocks: [
        {
          kind: "paragraph",
          text: "GV's design sprint is a five-day process for answering a critical question: map the problem on Monday, sketch on Tuesday, decide on Wednesday, build a realistic prototype on Thursday, and test it with five customers on Friday. A hackathon is a short, intense event where teams build something to demo. One is designed to learn before committing; the other is designed to build fast.",
        },
        {
          kind: "paragraph",
          text: "They combine well because each covers the other's weak spot. Hackathon teams often jump into code with an idea nobody has questioned, and the sprint's first half fixes that. Sprints usually stop at a prototype, and a hackathon gives you the hours to make that prototype real. The plans below are not an official GV format; they keep the sprint's order and principles and stretch the prototype step to fill the event.",
        },
        {
          kind: "table",
          caption: "Which guide to read for which situation",
          head: ["Situation", "Guide"],
          rows: [
            [
              "You only need to pick a team idea, fast (about 2 hours)",
              "How to choose a hackathon idea as a team",
            ],
            [
              "You want a full sprint in one day, without coding",
              "One-day design sprint agendas",
            ],
            [
              "You want the whole hackathon—idea, build, test, demo—to follow the sprint",
              "This page",
            ],
          ],
        },
      ],
    },
    {
      id: "idea-boost",
      heading:
        "A free tool for teams without a facilitator to decide what to build",
      blocks: [
        {
          kind: "paragraph",
          text: "Idea Boost is a web app that walks a team through picking a problem, turning it into a “How might we…?” question, writing ideas, and voting for one. In the plans below, it can stand in for everything from “Map and target” to “Decide,” before you start building.",
        },
        {
          kind: "table",
          caption: "What to check before using Idea Boost at a hackathon",
          head: ["Question", "Idea Boost"],
          rows: [
            FACTS.price,
            FACTS.signUp,
            FACTS.people,
            FACTS.voting,
            FACTS.process,
            [
              "Time",
              "Default timers add up to 84 minutes. Before you start, you can remove steps or shorten them",
            ],
          ],
        },
        {
          kind: "paragraph",
          text: "It has no steps for comparing drawn sketches, storyboarding, building, or user testing. If your team already knows what to build, skip it and start with the build plan.",
        },
      ],
    },
    {
      id: "plan-24",
      heading: "A 24-hour design sprint hackathon plan",
      blocks: [
        {
          kind: "paragraph",
          text: "Times are counted from the moment hacking starts. Before the event, line up three to five people who will try your prototype around hour 15: other participants, mentors, staff, or friends who match your target user.",
        },
        {
          kind: "table",
          caption: "24-hour plan",
          head: ["Hours", "Sprint stage", "What you do"],
          rows: [
            [
              "0:00–0:45",
              "Map and target",
              "Agree on a long-term goal in one sentence, sketch the user's journey, turn pain points into “How might we…?” notes, and vote on one target",
            ],
            [
              "0:45–1:45",
              "Sketch",
              "Look at similar products (10 min), take notes and sketch alone, run Crazy 8s, then draw one three-panel solution sketch each",
            ],
            [
              "1:45–2:30",
              "Decide",
              "Post the sketches, mark what you like in silence, vote, and let the decider pick one. Storyboard the demo flow in 6–8 frames",
            ],
            [
              "2:30–3:00",
              "Plan the build",
              "Cut the storyboard to the one path you will demo, list what you can fake, and split the work",
            ],
            [
              "3:00–15:00",
              "Prototype",
              "Build the demo path. Schedule sleep. At around hour 8, show the rough version to a mentor",
            ],
            [
              "15:00–17:00",
              "Test",
              "Have three to five people try it for about 10 minutes each while teammates silently note where they hesitate",
            ],
            [
              "17:00–21:00",
              "Fix",
              "Fix the problems you saw in testing, not the features you wish you had",
            ],
            [
              "21:00–24:00",
              "Demo",
              "Build the pitch around what you learned in testing and rehearse at least twice",
            ],
          ],
        },
        {
          kind: "list",
          ordered: true,
          items: [
            "Agree on a goal, map the user's journey, and pick one target with “How might we…?” notes (45 min).",
            "Sketch solutions alone, run Crazy 8s, and draw one three-panel sketch each (1 hour).",
            "Vote on the sketches, let the decider choose, and storyboard the demo flow (45 min).",
            "Cut the storyboard down to one demo path and split the build (30 min).",
            "Build the demo path, with a mentor check-in partway through (about 12 hours, including sleep).",
            "Test with three to five people and record where they get stuck (2 hours).",
            "Fix what testing revealed (4 hours).",
            "Prepare and rehearse the demo around what you learned (3 hours).",
          ],
        },
      ],
    },
    {
      id: "plan-48",
      heading: "A 48-hour (weekend) plan",
      blocks: [
        {
          kind: "paragraph",
          text: "With two days you can afford a slower start and two rounds of testing. The extra time goes to understanding the problem and to testing, not to more features.",
        },
        {
          kind: "table",
          caption: "48-hour plan",
          head: ["When", "What you do"],
          rows: [
            [
              "Day 1, first 2 hours",
              "Map and target, plus 10-minute talks with mentors or organizers who know the problem (a light version of the sprint's “Ask the Experts”)",
            ],
            ["Day 1, next 2 hours", "Sketch alone, decide, and storyboard"],
            ["Day 1, rest of the day", "Build the demo path"],
            [
              "Day 2, morning",
              "First test with three to five people, then fix the biggest problem",
            ],
            ["Day 2, early afternoon", "Second short test to check the fix"],
            [
              "Day 2, last 3 hours",
              "Freeze features, prepare the demo, and rehearse",
            ],
          ],
        },
      ],
    },
    {
      id: "roles",
      heading: "Roles in a small hackathon team",
      blocks: [
        {
          kind: "paragraph",
          text: "GV's sprint recommends a team of seven or fewer, with a decider who makes the final call and a facilitator who runs the clock. Hackathon teams are usually three to five people, so each person covers more than one role.",
        },
        {
          kind: "list",
          items: [
            "Decider: breaks ties when votes split. Agree on this person in the first five minutes, not when you are already stuck.",
            "Facilitator and timekeeper: keeps each stage to its timebox and calls the switch from deciding to building.",
            "Builders: most of the team during the prototype stage.",
            "Test host: recruits testers, runs the sessions, and makes sure findings reach the demo. Rotate this role if the team is small.",
          ],
        },
      ],
    },
    {
      id: "organizers",
      heading: "For organizers: running a design sprint hackathon",
      blocks: [
        {
          kind: "paragraph",
          text: "If you organize the event, you can make the sprint easy to follow for every team instead of leaving it to each one.",
        },
        {
          kind: "list",
          items: [
            "Publish the challenge as a problem with real people in it, not a list of technologies.",
            "Put a short expert session at the start: people who live with the problem answer teams' questions for 10–15 minutes each.",
            "Run a common clock: announce when the sketch and decide stages end so teams don't drift into coding early.",
            "Reserve a testing slot with real target users or volunteers before the demo, and plan who tests which team.",
            "Ask teams to show what they learned from testing in the demo, and include it in the judging criteria.",
          ],
        },
      ],
    },
    {
      id: "pitfalls",
      heading: "Common mistakes and how to avoid them",
      blocks: [
        {
          kind: "table",
          caption: "Mistakes and fixes",
          head: ["Mistake", "Fix"],
          rows: [
            [
              "Debating ideas for half the event",
              "Timebox deciding to under three hours and let the decider choose when votes split",
            ],
            [
              "Building every screen in the storyboard",
              "Build only the demo path and fake the rest with static screens or sample data",
            ],
            [
              "Skipping the test because time is short",
              "Book testers before the event; even 30 minutes with three people changes the demo",
            ],
            [
              "Explaining the product during the test",
              "Ask testers to think aloud and only note where they hesitate",
            ],
          ],
        },
      ],
    },
  ],
  faq: [
    {
      question: "How can a hackathon team choose an idea quickly?",
      answer:
        "Spend the first two to three hours mapping the problem, having everyone sketch ideas alone, and picking one solution after a vote—then start building. Do not try to settle it by open discussion; solo thinking time and a vote where nobody sees others' votes keep it short. Idea Boost has the steps from problems to a vote, with timers, built in.",
    },
    {
      question: "Can you run a design sprint during a hackathon?",
      answer:
        "Yes, if you compress the first three days (map, sketch, decide) into two to three hours, use the rest of the event to build, and keep a test with real people before the demo. The sprint's creators recommend five days, so treat this as an adaptation.",
    },
    {
      question:
        "What's the difference between a design sprint and a hackathon?",
      answer:
        "A design sprint is a five-day process from GV for learning whether an idea works: map, sketch, decide, prototype, and test with five customers. A sprint ends with what you learned from the test; a hackathon ends with what you built. Combining them means using the sprint's order to choose and test, and the hackathon's hours to build.",
    },
    {
      question:
        "What's the difference between a design sprint and a design thinking hackathon?",
      answer:
        "Design thinking is a broad approach to understanding people and their problems. A design sprint is a specific, timeboxed process from GV with fixed stages and roles. A “design thinking hackathon” usually means a hackathon that starts with user research and problem framing; the sprint gives that a concrete schedule.",
    },
    {
      question: "Who should test our hackathon prototype?",
      answer:
        "People who resemble your target user, ideally recruited before the event. If that isn't possible, use participants from other teams, mentors, or staff, and tell the judges who tested it.",
    },
    {
      question: "How many people should be on the team?",
      answer:
        "GV recommends seven or fewer for a sprint. Hackathon teams of three to five work well; each person covers more than one role.",
    },
  ],
  sources: [
    {
      label: "GV — The Design Sprint",
      url: "https://www.gv.com/sprint/",
    },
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
    "hackathon-idea",
    "design-sprint-one-day",
    "design-sprint",
    "crazy-8s",
    "hackathon-theme-examples",
    "design-sprint-ai",
  ],
};
