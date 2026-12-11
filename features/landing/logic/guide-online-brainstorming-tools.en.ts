import type { Guide } from "./guide-types";

/** 他社の料金・機能を各社の公式ページ（米国の英語版）で確かめた日。表と本文はこの日の内容。 */
const CHECKED_ON = "December 3, 2026";

export const brainstormingToolsGuideEn: Guide = {
  slug: "online-brainstorming-tools",
  title: "Free Online Brainstorming Tools for Teams, Compared | Idea Boost",
  heading:
    "Free online brainstorming tools and websites for teams compared: FigJam, Miro, Mural, Canva, Excalidraw, and Idea Boost",
  description:
    "Free online brainstorming tools compared: FigJam, Miro, Mural, Canva, Excalidraw, and Idea Boost: free plans, paid prices, voting and timers.",
  summary: `The main free online brainstorming tools for teams are FigJam, Miro, Mural, Canva's whiteboard, Excalidraw, and Idea Boost. Pick FigJam or Miro to sketch freely and move on to designs or plans, Mural for facilitated workshops with voting and timers on the free plan, Canva to turn ideas into slides, Excalidraw for quick hand-drawn diagrams, and Idea Boost to go from problems to one team idea without a facilitator. Prices and features were checked on each vendor's official US website on ${CHECKED_ON}.`,
  keywords: [
    "free online brainstorming tools",
    "Miro alternatives",
    "online whiteboard comparison",
    "brainstorming tools for hackathons",
  ],
  datePublished: "2026-12-03",
  dateModified: "2026-12-11",
  sections: [
    {
      id: "summary",
      heading: "Quick answer: choose by what you want to do",
      blocks: [
        {
          kind: "list",
          items: [
            "Brainstorm, then sketch screens and UI right away: FigJam",
            "Run brainstorming, planning, and retros on one board: Miro",
            "Facilitate a workshop with voting and a timer on a free plan: Mural",
            "Turn the ideas into a presentation: Canva Whiteboards",
            "Draw a quick hand-drawn diagram together: Excalidraw",
            "Go from problems to a question to one idea, without a facilitator: Idea Boost",
          ],
        },
        {
          kind: "paragraph",
          text: "FigJam, Miro, Mural, Canva, and Excalidraw are open canvases: you can draw anything, and the team decides how to run the session. Idea Boost is not a canvas. It is a web app that walks a team through a fixed order of problems, a question, and ideas to find an idea people will actually use. Because they solve different problems, many teams use them together.",
        },
      ],
    },
    {
      id: "checklist",
      heading: "What to look for in a free brainstorming website",
      blocks: [
        {
          kind: "list",
          items: [
            "Free plan limits: how many boards or files you can keep editing, and what happens to older ones",
            "Joining: whether teammates need their own account, or can join from a link",
            "Real-time editing: whether everyone can add sticky notes at the same time",
            "Voting: whether people can vote without seeing others' votes, so the first votes don't sway the rest",
            "Timer: whether a timer everyone can see is included, so writing and sharing stay separate",
            "After the session: whether you can export or copy the results",
          ],
        },
      ],
    },
    {
      id: "comparison",
      heading: "Comparison: free plan limits, paid prices, voting, and timers",
      blocks: [
        {
          kind: "paragraph",
          text: `We checked each vendor's official pricing and feature pages (US website, prices in US dollars) on ${CHECKED_ON}. Prices are as shown on those pages; billing terms and offers change, so confirm on the official page before you buy.`,
        },
        {
          kind: "table",
          caption: "Free plan limits and lowest paid price",
          head: ["Tool", "What the free plan includes", "Lowest paid price"],
          rows: [
            [
              "FigJam",
              "Starter plan: co-edit up to 3 files (across Figma) with unlimited collaborators",
              "$3/month per Collab seat (Professional plan; the price shown with annual billing selected)",
            ],
            [
              "Miro",
              "3 editable boards (the most recent three); unlimited team members",
              "$8/month per member, billed yearly (Starter)",
            ],
            [
              "Mural",
              "Unlimited members; 3 editable murals at a time; view-only visitors",
              "$9.99/month per member billed annually, or $12 billed monthly (Team+)",
            ],
            [
              "Canva Whiteboards",
              "The online whiteboard is free",
              "Canva Pro: $18/month for one person, billed monthly (a 50% introductory offer was shown on the day we checked)",
            ],
            [
              "Excalidraw",
              "Free forever on excalidraw.com, unlimited collaborators; the code is open source (MIT)",
              "$6/month per user billed annually, or $7 billed monthly (Excalidraw+)",
            ],
            ["Idea Boost", "Currently free", "No paid plan at the moment"],
          ],
        },
        {
          kind: "table",
          caption: "Strengths, voting, and timers",
          head: ["Tool", "Best at", "Voting and timer"],
          rows: [
            [
              "FigJam",
              "Sticky notes, shapes, and templates; easy to move into UI design in Figma",
              "Shared timer on all plans, including the free Starter plan; voting on Professional and above",
            ],
            [
              "Miro",
              "Sticky notes, diagrams, templates, and integrations for brainstorming through planning and retros",
              "Voting and timer on Starter and above; not on the Free plan",
            ],
            [
              "Mural",
              "Facilitated workshops, with facilitation features such as anonymous voting and reactions",
              "Anonymous voting and a timer on all plans, including Free",
            ],
            [
              "Canva Whiteboards",
              "Carrying whiteboard content straight into Canva docs and slides",
              "A timer with music and reactions; no dedicated voting feature listed",
            ],
            [
              "Excalidraw",
              "Hand-drawn style diagrams drawn together in real time, with end-to-end encryption",
              "No voting or timer listed",
            ],
            [
              "Idea Boost",
              "Guiding a team from problems to a question to one idea with on-screen guides",
              "A timer for every step, plus two kinds of votes cast without seeing others' votes",
            ],
          ],
        },
      ],
    },
    {
      id: "tools",
      heading: "What each tool is like",
      blocks: [
        {
          kind: "example",
          label: "What you can do in each tool",
          items: [
            {
              label: "FigJam",
              text: "Figma's online whiteboard. Teams co-edit with sticky notes, shapes, and templates. After brainstorming, you can start sketching screens without leaving Figma.",
            },
            {
              label: "Miro",
              text: "An online whiteboard with sticky notes, diagrams, a large template library, and many integrations. One board can hold brainstorming, planning, and retrospectives.",
            },
            {
              label: "Mural",
              text: "A visual collaboration whiteboard built around facilitation. Even the free plan includes facilitation features like anonymous voting and a timer, which makes it a common Miro alternative for workshops.",
            },
            {
              label: "Canva Whiteboards",
              text: "A whiteboard inside Canva with sticky notes, reactions, and a timer, edited together in real time. Ideas can go straight into the documents and slides you make in Canva.",
            },
            {
              label: "Excalidraw",
              text: "An online whiteboard for hand-drawn style diagrams, with real-time collaboration and end-to-end encryption. The source code is public.",
            },
            {
              label: "Idea Boost",
              text: "A web app for the start of a hackathon, pitch competition, or team project, built to find an idea people will actually use. The team lists everyday problems, rewrites one as a “How might we…?” question, brainstorms, and votes without seeing anyone else's votes. Inspired by the design sprint, it guides every step with on-screen instructions and timers.",
            },
          ],
        },
      ],
    },
    {
      id: "hackathons",
      heading: "Miro alternatives for hackathons",
      blocks: [
        {
          kind: "paragraph",
          text: "At a hackathon, the first hour is usually spent deciding what to build, often with teammates who just met and no facilitator. An open canvas like Miro leaves the process up to the team, and its free plan has no voting or timer. Alternatives worth considering:",
        },
        {
          kind: "list",
          items: [
            "Idea Boost: walks the team from problems to one idea with built-in steps, timers, and private voting. Guests join with just a name, no account needed.",
            "Mural: keeps a free canvas but adds anonymous voting and a timer on the free plan.",
            "FigJam: if the team will design screens next, ideas and UI can live in the same Figma file.",
            "Excalidraw: free and quick for sketching the architecture of what you decided to build.",
          ],
        },
      ],
    },
    {
      id: "scenes",
      heading: "Which tool fits which situation",
      blocks: [
        {
          kind: "table",
          caption: "Recommended tool by situation",
          head: ["Situation", "Tool", "Why"],
          rows: [
            [
              "Deciding what to build right after a hackathon or pitch competition kicks off",
              "Idea Boost",
              "The on-screen guide takes the team from problems to one idea without planning the process",
            ],
            [
              "Sketching app screens for the idea you picked",
              "FigJam",
              "The whiteboard and UI design live in the same Figma workspace",
            ],
            [
              "Designing an internal workshop or retrospective",
              "Miro",
              "Lots of templates and integrations let a facilitator shape the session",
            ],
            [
              "A facilitated workshop on a free plan",
              "Mural",
              "Voting and a timer are included even on the free plan",
            ],
            [
              "Turning brainstorm results into a deck quickly",
              "Canva Whiteboards",
              "Whiteboard content flows straight into Canva designs",
            ],
            [
              "Drawing a system or flow diagram together fast",
              "Excalidraw",
              "Quick hand-drawn diagrams on a shared canvas",
            ],
          ],
        },
      ],
    },
    {
      id: "idea-boost-fit",
      heading: "When Idea Boost fits, and when it doesn't",
      blocks: [
        {
          kind: "paragraph",
          text: "Idea Boost is not trying to be a whiteboard where you can draw anything. It narrows the process of deciding on a team idea and guides it on screen.",
        },
        { kind: "paragraph", text: "Good fit:" },
        {
          kind: "list",
          items: [
            "Teams without a facilitator, or new to ideation, that need to agree on one idea",
            "Deciding what to build at the start of a hackathon, pitch competition, or team project",
            "Choosing without being swayed by the loudest voice or other people's votes",
            "Letting people without a Google account join as guests by entering just a name",
          ],
        },
        { kind: "paragraph", text: "Not a fit:" },
        {
          kind: "list",
          items: [
            "Freely drawing diagrams, screens, or documents (there is no open canvas)",
            "Designing your own workshop format (the flow is fixed)",
            "Prototyping and user testing (the scope ends at choosing one idea)",
            "Keeping results forever (you can revisit them for 180 days after the first completion; copy them or save them as text or a PNG image)",
          ],
        },
        {
          kind: "paragraph",
          text: "For example, decide the problem, question, and idea in Idea Boost, then sketch the screens or architecture in FigJam or Excalidraw. Deciding and drawing stay separate.",
        },
      ],
    },
  ],
  faq: [
    {
      question: "What are the best free online brainstorming tools for teams?",
      answer: `FigJam, Miro, Mural, Canva Whiteboards, Excalidraw, and Idea Boost can all be used for free. FigJam, Miro, and Mural limit how many files or boards you can edit on the free plan (checked on official pages on ${CHECKED_ON}). Pick FigJam or Miro to draw freely; pick Idea Boost if you want built-in steps and timers that take a team from problems to one idea without a facilitator.`,
    },
    {
      question:
        "Is there a brainstorming tool that works without a facilitator?",
      answer:
        "Idea Boost guides each step with on-screen instructions and timers, so a team can run it without a facilitator. With whiteboard tools, the team picks a template and decides the process itself.",
    },
    {
      question: "What is a good free Miro alternative with voting?",
      answer: `On ${CHECKED_ON}, Miro's pricing page listed voting and timer as not included on the Free plan, while Mural listed anonymous voting and a timer on all plans, including Free. Idea Boost includes voting and step timers for free.`,
    },
    {
      question: "How do FigJam and Miro differ?",
      answer:
        "Both are online whiteboards for co-editing with sticky notes and shapes. FigJam connects naturally to UI design in Figma; Miro offers more templates and integrations and covers planning and retros as well.",
    },
    {
      question: "When was this pricing information checked?",
      answer: `We checked each vendor's official US pricing and feature pages on ${CHECKED_ON}. Plans and prices change, so confirm on the official page before you choose.`,
    },
  ],
  sources: [
    { label: "Figma — Pricing", url: "https://www.figma.com/pricing/" },
    {
      label: "Figma — Pricing FAQ",
      url: "https://www.figma.com/pricing-faq/",
    },
    { label: "Miro — Pricing", url: "https://miro.com/pricing/" },
    { label: "Mural — Pricing", url: "https://www.mural.co/pricing" },
    { label: "Canva — Pricing", url: "https://www.canva.com/pricing/" },
    {
      label: "Canva — Online whiteboard",
      url: "https://www.canva.com/online-whiteboard/",
    },
    {
      label: "Excalidraw+ — Pricing",
      url: "https://plus.excalidraw.com/pricing",
    },
    {
      label: "Excalidraw — GitHub",
      url: "https://github.com/excalidraw/excalidraw",
    },
  ],
  related: [
    "brainstorming",
    "idea-voting",
    "hackathon-idea",
    "online-whiteboard-comparison",
    "idea-boost-vs-miro-figjam",
  ],
};
