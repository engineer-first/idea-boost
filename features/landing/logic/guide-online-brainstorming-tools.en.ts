import type { Guide } from "./guide-types";

/** 他社の料金・機能を各社の公式ページ（英語版）で確かめた日。表と本文はこの日の内容。 */
const CHECKED_ON = "December 28, 2026";

export const brainstormingToolsGuideEn: Guide = {
  slug: "online-brainstorming-tools",
  title: "9 Free Online Brainstorming Tools and Their Limits | Idea Boost",
  heading:
    "9 free online brainstorming tools for teams, compared by what the free plan allows",
  description:
    "Compare 9 free online brainstorming tools: how many boards you get, who can join without an account, and whether voting and a timer are free.",
  summary: `For a free whiteboard with voting and a timer, use Mural. To sketch screens next, use FigJam; to keep planning on the same board, Miro; to make slides, Canva. For mind maps, use Coggle or MindMeister. If nobody wants to run the session, Idea Boost walks the team from problems to one idea. We make Idea Boost, so we also list where it is the wrong choice. Free plan details come from each vendor's official pages, checked on ${CHECKED_ON}.`,
  keywords: [
    "free online brainstorming tools",
    "virtual brainstorming tools",
    "brainstorming websites",
    "Miro board for brainstorming",
  ],
  datePublished: "2026-12-03",
  dateModified: "2026-12-28",
  sections: [
    {
      id: "summary",
      heading: "Quick answer: pick by what you need",
      blocks: [
        {
          kind: "list",
          items: [
            "Voting and a timer on a free whiteboard: Mural",
            "Ideas first, then app screens: FigJam",
            "One board for ideas, planning, and retros: Miro",
            "Ideas that end up in a slide deck: Canva Whiteboards",
            "A quick sketch or system diagram: Excalidraw",
            "A team that already uses Lucidchart: Lucidspark",
            "Ideas that branch from one topic: Coggle or MindMeister",
            "No facilitator, and one idea to agree on: Idea Boost",
          ],
        },
      ],
    },
    {
      id: "comparison",
      heading: "What each free plan includes",
      blocks: [
        {
          kind: "paragraph",
          text: `Checked on each vendor's official pages on ${CHECKED_ON}; the links are under Sources. “Not listed” means we did not find it on those pages, not that it is impossible.`,
        },
        {
          kind: "table",
          caption: "Free plan limits, voting, timers, and guests",
          head: [
            "Tool",
            "Boards and people",
            "Voting and timer",
            "Joining without an account",
          ],
          rows: [
            [
              "FigJam",
              "3 files you can co-edit; unlimited collaborators",
              "Timer: free. Starting a vote: paid",
              "Paid plans only (24-hour open sessions)",
            ],
            [
              "Miro",
              "3 editable boards (the most recent); unlimited team members",
              "Both paid",
              "View only; visitor editing is paid",
            ],
            [
              "Mural",
              "3 editable murals at a time; unlimited members",
              "Both free; votes are anonymous",
              "View only; visitor editing is paid",
            ],
            [
              "Canva Whiteboards",
              "As many whiteboards as you need",
              "Timer: free. Voting: not listed (stickies take reactions)",
              "Yes, according to Canva; its page does not say if a plan is required",
            ],
            [
              "Lucidspark",
              "3 editable boards",
              "Both paid (Team plan)",
              "Guest collaborators are paid (Team plan)",
            ],
            [
              "Excalidraw",
              "1 scene; unlimited collaborators; the code is open source (MIT)",
              "Not listed",
              "Yes; the free version has no user accounts, and you invite people by link",
            ],
            [
              "Coggle",
              "3 private diagrams, unlimited public ones; real-time editing",
              "Not listed",
              "Editing by secret link is paid; invite by email on Free",
            ],
            [
              "MindMeister",
              "3 mind maps, plus unlimited whiteboards during beta; unlimited collaborators",
              "Not listed",
              "Not listed",
            ],
            [
              "Idea Boost",
              "Everything is currently free; up to 20 people in a room",
              "Both free; in the guided flow, votes stay hidden until voting ends",
              "Yes; guests enter just a name",
            ],
          ],
        },
        {
          kind: "table",
          caption: "Lowest paid price and what it adds",
          head: ["Tool", "Lowest paid price", "What you would pay for"],
          rows: [
            [
              "FigJam",
              "$3/month per Collab seat (Professional, billed annually)",
              "Voting, open sessions, unlimited files",
            ],
            [
              "Miro",
              "$8/month per member, billed yearly (Starter)",
              "Unlimited boards, voting, timer, private mode, visitor editing",
            ],
            [
              "Mural",
              "$9.99/month per member billed annually, or $12 monthly (Team+)",
              "Unlimited murals, visitor editing, private rooms",
            ],
            [
              "Canva Whiteboards",
              "$144/year for one person, or $18 billed monthly (Pro)",
              "Premium templates and photos, a larger AI allowance",
            ],
            [
              "Lucidspark",
              "We could not see the US dollar price",
              "Unlimited boards (Individual); voting, timer, guests (Team)",
            ],
            [
              "Excalidraw",
              "$6/month per user, billed annually (Excalidraw+)",
              "Unlimited scenes saved to the cloud, access management",
            ],
            [
              "Coggle",
              "$5/month (Awesome)",
              "Unlimited private diagrams, editing by link without a login",
            ],
            [
              "MindMeister",
              "We could not see the US dollar price",
              "Unlimited maps, file exports, version history",
            ],
            ["Idea Boost", "No paid plan at the moment", "—"],
          ],
        },
      ],
    },
    {
      id: "kinds",
      heading: "Three kinds of brainstorming websites",
      blocks: [
        {
          kind: "table",
          caption: "Whiteboards, mind maps, and guided sessions",
          head: ["Kind", "Works well when", "Watch out for"],
          rows: [
            [
              "Online whiteboard: FigJam, Miro, Mural, Canva, Lucidspark, Excalidraw",
              "Many people add sticky notes at once, or you need to draw",
              "A blank board has no process. Someone has to plan and run the session",
            ],
            [
              "Mind map: Coggle, MindMeister",
              "One person or a small group breaks a topic into branches",
              "The first branches steer everyone, and we found no voting feature on either tool's plan page",
            ],
            [
              "Guided session: Idea Boost",
              "A team has to end with one idea and nobody wants to facilitate",
              "The steps suit choosing an idea, not open-ended planning",
            ],
          ],
        },
      ],
    },
    {
      id: "miro-board",
      heading: "How to set up a Miro board for brainstorming on the free plan",
      blocks: [
        {
          kind: "paragraph",
          text: "Miro's Free plan has no voting, timer, or private mode, so plan around those three gaps.",
        },
        {
          kind: "list",
          ordered: true,
          items: [
            "Check your board count. Only the three most recent boards stay editable.",
            "Invite people as team members. The number is unlimited on Free, but visitors without an account can only view.",
            "Open a brainstorming or brainwriting template, or draw one area per person on a blank board.",
            "Write the question at the top, then add sticky notes in bulk so nobody waits for a blank one.",
            "Time the writing with a phone or your video call. To keep ideas private, have people write in their own notes app and paste them in together.",
            "Group similar notes, then vote by hand: give everyone three small dots to place on the notes they prefer. These votes are visible, so ask people to choose before anyone places a dot.",
            "Save the result. Free exports are low resolution, so copy the chosen notes as text too.",
          ],
        },
        {
          kind: "paragraph",
          text: "If you need built-in voting every week, pay for Miro Starter or run that part in Mural or Idea Boost.",
        },
      ],
    },
    {
      id: "run-session",
      heading: "How to run a virtual brainstorming session in any tool",
      blocks: [
        {
          kind: "list",
          ordered: true,
          items: [
            "Before the call, send the link and ask everyone to add one test note. Access problems surface here, not in the first ten minutes.",
            "Agree on one question. “How might we help new members speak up?” works better than “ideas for the club”.",
            "Write alone and in silence for about five minutes, with cameras optional and microphones off.",
            "Share one person at a time. Read notes out; do not judge them yet.",
            "Group similar notes and name each group.",
            "Vote before discussing, so the first opinion spoken does not set the result.",
            "Decide on one idea, and write down who does what next before the call ends.",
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
              "A facilitated workshop with no budget",
              "Mural",
              "Voting, a timer, and private mode are on the free plan",
            ],
            [
              "Outside guests who will not create an account",
              "Canva Whiteboards or Idea Boost",
              "Canva says teammates can work without one; Idea Boost guests enter just a name",
            ],
            [
              "A hackathon team that must decide what to build",
              "Idea Boost, then FigJam or Excalidraw",
              "Agree on the idea first, then sketch screens or the architecture",
            ],
            [
              "A design team already in Figma",
              "FigJam",
              "Ideas and screens stay in one place",
            ],
            [
              "A product team that plans in Jira or Asana",
              "Miro",
              "Paid plans connect to both, so notes can become tasks",
            ],
            [
              "Outlining a talk, an essay, or a study topic",
              "Coggle or MindMeister",
              "Branches show structure better than loose notes",
            ],
          ],
        },
      ],
    },
    {
      id: "idea-boost-fit",
      heading: "When not to use Idea Boost",
      blocks: [
        {
          kind: "paragraph",
          text: "Idea Boost is our own tool. It is built for one job: a team writes down problems, turns one into a “How might we…?” question, collects ideas, votes, and picks one. Choose something else in these cases:",
        },
        {
          kind: "list",
          items: [
            "Detailed diagrams or UI design. There is a free board with notes, a pen, and simple shapes, but Miro, FigJam, and Lucidspark do far more.",
            "More than 20 people in one session.",
            "A quick ten-minute brainstorm. Teams that finished the full flow took about two hours (median of 17 sessions through October 2026). You can remove steps, but a plain whiteboard is faster to open.",
            "Phones only. Full board functionality is not guaranteed on every smartphone.",
            "A permanent archive. Results can be reopened for 180 days after the session is first completed, so copy them or save them as text or a PNG image.",
            "A large template library or links to project management tools. Miro is the better choice.",
          ],
        },
      ],
    },
  ],
  faq: [
    {
      question: "What are the best free online brainstorming tools for teams?",
      answer:
        "Mural is the strongest free whiteboard for a facilitated session, because voting and a timer are included. FigJam suits design teams, Miro suits teams that keep planning on the board, and Canva suits teams making slides. Idea Boost suits teams without a facilitator that need to agree on one idea.",
    },
    {
      question: "Can I use Miro for brainstorming for free?",
      answer: `Yes. On ${CHECKED_ON}, Miro's Free plan included three editable boards and unlimited team members. Voting, the timer, and private mode started at the paid Starter plan.`,
    },
    {
      question: "Which brainstorming websites work without an account?",
      answer:
        "Canva says people can work on a whiteboard with you even without a Canva account, and Idea Boost guests join with just a name. Excalidraw's free version has no user accounts: you share a link. In FigJam, Miro, and Mural, editing without an account requires the board owner to be on a paid plan.",
    },
    {
      question:
        "Is there a brainstorming tool that works without a facilitator?",
      answer:
        "Idea Boost guides each step with on-screen instructions and timers, so a team can run it without a facilitator. With a whiteboard or a mind map, someone on the team needs to choose the steps and keep time.",
    },
    {
      question: "Should I use a whiteboard or a mind map to brainstorm?",
      answer:
        "Use a whiteboard when several people add ideas at the same time and you will group and vote on them. Use a mind map when you are breaking one topic into parts, alone or in a small group.",
    },
  ],
  sources: [
    { label: "Figma — Pricing", url: "https://www.figma.com/pricing/" },
    {
      label: "Figma — Pricing FAQ",
      url: "https://www.figma.com/pricing-faq/",
    },
    {
      label: "Figma Learn — Stay on track with the timer in FigJam",
      url: "https://help.figma.com/hc/en-us/articles/4402269549591",
    },
    {
      label: "Figma Learn — Run voting sessions in FigJam",
      url: "https://help.figma.com/hc/en-us/articles/9359912208663",
    },
    {
      label: "Figma Learn — Invite visitors to an open session",
      url: "https://help.figma.com/hc/en-us/articles/4410786053911",
    },
    { label: "Miro — Pricing", url: "https://miro.com/pricing/" },
    {
      label: "Miro — Online brainstorming tool",
      url: "https://miro.com/online-brainstorm-tool/",
    },
    {
      label: "Miro Help Center — Miro for ideation & brainstorming",
      url: "https://help.miro.com/hc/en-us/articles/4404066687122-Miro-for-ideation-brainstorming",
    },
    {
      label: "Miro Help Center — Voting",
      url: "https://help.miro.com/hc/en-us/articles/360017572274",
    },
    { label: "Mural — Pricing", url: "https://www.mural.co/pricing" },
    { label: "Canva — Pricing", url: "https://www.canva.com/pricing/" },
    {
      label: "Canva — Online whiteboard",
      url: "https://www.canva.com/online-whiteboard/",
    },
    {
      label: "Lucidspark — Pricing",
      url: "https://lucid.co/pricing/lucidspark",
    },
    {
      label: "Excalidraw+ — Pricing",
      url: "https://plus.excalidraw.com/pricing",
    },
    {
      label: "Excalidraw — GitHub",
      url: "https://github.com/excalidraw/excalidraw",
    },
    { label: "Coggle — Plans and features", url: "https://coggle.it/" },
    {
      label: "MindMeister — Pricing",
      url: "https://www.mindmeister.com/pricing",
    },
  ],
  related: [
    "online-whiteboard-comparison",
    "brainstorming",
    "brainstorming-alone",
    "idea-voting",
    "hackathon-idea",
    "idea-boost-vs-miro-figjam",
  ],
};
