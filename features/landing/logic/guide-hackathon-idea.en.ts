import type { Guide } from "./guide-types";

const DIEHL_STROEBE = {
  label: "Diehl & Stroebe (1987) Productivity loss in brainstorming groups",
  url: "https://doi.org/10.1037/0022-3514.53.3.497",
};
const GV_SPRINT = {
  label: "GV — The Design Sprint",
  url: "https://www.gv.com/sprint/",
};
const IDEO_HMW = {
  label: "IDEO Design Kit — How Might We",
  url: "https://www.designkit.org/methods/how-might-we.html",
};

export const hackathonIdeaGuideEn: Guide = {
  slug: "hackathon-idea",
  title: "How to Choose a Hackathon Idea as a Team | Idea Boost",
  heading: "How to choose a hackathon idea as a team in about 2 hours",
  description:
    "Stuck on a hackathon idea? A 2-hour team process: start from real problems, frame a “How might we” question, brainstorm, then dot vote to pick one.",
  summary:
    "The fastest way to land on a hackathon idea is not to pitch ideas at each other. Instead, (1) list real problems, (2) turn the best one into a “How might we…?” question, and (3) brainstorm answers, vote privately, and then discuss to pick one. At every stage, write on your own first and share afterward. The whole process takes about two hours.",
  keywords: [
    "hackathon idea",
    "how to come up with hackathon ideas",
    "hackathon brainstorming",
  ],
  datePublished: "2026-11-28",
  dateModified: "2026-12-10",
  sections: [
    {
      id: "why",
      heading: "Why hackathon teams get stuck choosing an idea",
      blocks: [
        {
          kind: "list",
          items: [
            "Starting with solutions: “What should we build?” turns into a contest of personal taste, with nothing to compare ideas against.",
            "Brainstorming out loud: in spoken group brainstorming, people wait for their turn and forget ideas in the meantime, which lowers the number of ideas (Diehl & Stroebe, 1987). Groups also tend to drift toward whoever spoke first or loudest.",
            "Running out the clock: without an agreed way to choose, the team picks whatever is on the table when time runs out, then re-argues it once coding starts.",
          ],
        },
      ],
    },
    {
      id: "steps",
      heading: "A 2-hour process to pick one hackathon idea",
      blocks: [
        {
          kind: "paragraph",
          text: "Split the work into four stages. In each stage, repeat the same rhythm: write alone, share in turns, choose one. The times are a guide; shrink them to fit your event.",
        },
        {
          kind: "table",
          caption: "Stages and suggested timing",
          head: ["Stage", "Time", "What you do", "Output"],
          rows: [
            [
              "1. List problems",
              "30 min",
              "Everyone writes everyday problems on sticky notes, shares them, and the team picks one",
              "The problem to solve",
            ],
            [
              "2. Frame a question",
              "30 min",
              "Rewrite the problem as “How might we…?” questions and pick one",
              "The question",
            ],
            [
              "3. Generate ideas",
              "40 min",
              "Everyone writes answers to the question, then shares and builds on others' ideas",
              "Candidate ideas",
            ],
            [
              "4. Vote and decide",
              "20 min",
              "Vote without seeing others' votes, then discuss the results and choose one",
              "The idea to build",
            ],
          ],
        },
      ],
    },
    {
      id: "problem",
      heading: "Step 1: Start from problems, not ideas",
      blocks: [
        {
          kind: "paragraph",
          text: "Ask “What has been bothering you lately?” rather than “What should we build?” Real problems tell you who the project is for, and they give you a ready answer when judges ask why you built it.",
        },
        {
          kind: "list",
          items: [
            "If the hackathon has a theme, keep problems inside that theme.",
            "If you want to use a specific technology, ask “Whose life gets easier with this, and how?” before listing problems.",
            "Group similar problems and pick the one the whole team actually wants to solve.",
          ],
        },
        {
          kind: "example",
          label: "Example",
          items: [
            {
              label: "Problem",
              text: "I stay up late and go to bed at a different time every night",
            },
          ],
        },
      ],
    },
    {
      id: "question",
      heading: "Step 2: Turn it into a “How might we” question",
      blocks: [
        {
          kind: "paragraph",
          text: "Reframe the chosen problem as a “How might we…?” (HMW) question, a technique popularized by IDEO. Too broad and ideas get vague; too narrow and there is only one answer. Aim for a question that invites several different ideas.",
        },
        {
          kind: "example",
          label: "Getting the scope right",
          items: [
            { label: "Too broad", text: "How might we improve sleep?" },
            {
              label: "Too narrow (solution built in)",
              text: "How might we ring an alarm at 11 p.m.?",
            },
            {
              label: "Just right",
              text: "How might we wrap up evening work with ease?",
            },
          ],
        },
      ],
    },
    {
      id: "ideas",
      heading: "Step 3: Generate hackathon ideas from the question",
      blocks: [
        {
          kind: "list",
          items: [
            "Write alone first. If you cannot see others' ideas until you share, you will not drift toward the same idea.",
            "Go for quantity. Do not judge yet; write down everything.",
            "After sharing, build on each other's ideas (“What if we did that in the morning?”).",
            "When stuck, change the angle: a different situation? a different person? the opposite?",
          ],
        },
      ],
    },
    {
      id: "decide",
      heading: "Step 4: Dot vote, then talk and decide",
      blocks: [
        {
          kind: "paragraph",
          text: "Once ideas are on the board, everyone votes at the same time without seeing other votes. Google Ventures' design sprint uses the same silent voting before discussion. Votes are input for the conversation, not the decision itself: look at where they landed, explain why you voted, and choose one.",
        },
        {
          kind: "paragraph",
          text: "Two kinds of votes help you see both what the team wants to build and what people need:",
        },
        {
          kind: "list",
          items: [
            "Top pick (I want to work on this): 1 vote per person",
            "High potential (valuable to people beyond me): 3 votes per person",
          ],
        },
        {
          kind: "paragraph",
          text: "Before you commit, check the idea against these criteria:",
        },
        {
          kind: "list",
          items: [
            "You can say in one sentence whose problem it solves",
            "It fits the judging criteria (novelty, technical depth, usefulness, and so on)",
            "You can make one key moment work for the demo in the time left",
            "Everyone on the team wants to build it",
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
          caption: "Common mistakes and fixes",
          head: ["Mistake", "Fix"],
          rows: [
            [
              "Picking a tech stack first and not knowing who it is for",
              "Write the problem in one line first, and only compare ideas that solve it",
            ],
            [
              "The loudest person's idea wins",
              "Write alone before sharing, and vote all at once without seeing others' votes",
            ],
            [
              "Too many ideas to choose from",
              "Filter by whether each idea answers the question, then vote on what remains",
            ],
            [
              "Re-arguing the idea after coding starts",
              "Write down the problem, question, and idea, and keep them where the team can see them",
            ],
            [
              "Overbuilding and running out of time",
              "Decide the one moment you will show in the demo and build that first",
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
        "Work in a fixed order—list problems, turn one into a “How might we…?” question, generate ideas, then vote—and at each stage write alone before sharing; that gets a team to one idea in about two hours. Vote all at once without seeing others' votes so the loudest voice does not decide. Idea Boost has these steps and timers built in, so you can run it without a facilitator.",
    },
    {
      question: "How long should a team spend choosing a hackathon idea?",
      answer:
        "About two hours is a good target. For short events you can halve each stage, but do not skip turning the problem into a question; it saves time later.",
    },
    {
      question: "Does this work when the hackathon has a set theme?",
      answer:
        "Yes. Keep the problems you list within the theme and run the same process.",
    },
    {
      question: "Can a team of strangers use this?",
      answer:
        "Yes. Because everyone writes alone and then shares in turns, quieter people and newcomers get the same say as everyone else.",
    },
    {
      question: "Can we do this at an online hackathon?",
      answer:
        "Yes. Any tool with shared sticky notes works. In Idea Boost, teammates join the same room with an invitation code and follow on-screen guides and timers.",
    },
  ],
  sources: [GV_SPRINT, IDEO_HMW, DIEHL_STROEBE],
  howTo: { sectionId: "steps", totalTime: "PT2H" },
  related: [
    "how-might-we",
    "idea-voting",
    "design-sprint",
    "brainstorming",
    "design-sprint-hackathon",
    "idea-boost-vs-miro-figjam",
  ],
};
