import type { Guide } from "./guide-types";

export const brainstormingParticipationGuideEn: Guide = {
  slug: "brainstorming-participation",
  title: "How to Get Everyone to Participate in Brainstorming | Idea Boost",
  heading:
    "How to get everyone to participate in online brainstorming: write alone first, hide names, decide by vote",
  description:
    "How to get everyone to participate in brainstorming, online or in person: have people write alone first, share ideas without names, and decide by a hidden vote.",
  summary:
    "To get everyone to participate in a brainstorm, add three things before any discussion: (1) give everyone time to write ideas silently on their own, (2) share the ideas without names attached, and (3) vote before discussing, without anyone seeing others' votes, then discuss the top-voted ideas and pick one. Quiet people usually have ideas; the format holds them back—they forget ideas while waiting for a turn, hold back because of how others might react, or watch the group drift toward the loudest voice. Online, taking turns is even harder, so these three changes matter even more.",
  keywords: [
    "get everyone to participate in brainstorming",
    "how to get everyone to participate in online brainstorming",
    "brainstorming quiet team members",
  ],
  datePublished: "2026-12-05",
  dateModified: "2026-12-05",
  howTo: { sectionId: "steps", totalTime: "PT30M" },
  sections: [
    {
      id: "why",
      heading: "Silence is a format problem, not a personality problem",
      blocks: [
        {
          kind: "paragraph",
          text: "Research has found that groups talking ideas through produce fewer ideas than the same number of people working separately and pooling them (Diehl & Stroebe, 1987; Mullen, Johnson & Salas, 1991). The main reason is that only one person can speak at a time, so others forget ideas or miss their chance while they wait. People also hold ideas back because they worry about how others will react.",
        },
        {
          kind: "paragraph",
          text: "So instead of urging quiet people to speak up, change the format so ideas come out without anyone having to speak.",
        },
        {
          kind: "table",
          caption: "Why participation is uneven, and what to change",
          head: ["What happens", "What to change"],
          rows: [
            [
              "Ideas are forgotten or never said while people wait for a turn",
              "Everyone writes at the same time, silently and alone",
            ],
            [
              "People hold back because of how others might react",
              "Share ideas without showing who wrote them",
            ],
            [
              "The group settles on the loudest or most senior person's idea",
              "Vote before discussing, without seeing others' votes, then discuss the top-voted ideas",
            ],
          ],
        },
      ],
    },
    {
      id: "steps",
      heading: "A brainstorm where everyone contributes (about 30 minutes)",
      blocks: [
        {
          kind: "list",
          ordered: true,
          items: [
            "Show the question in one sentence (3 minutes). A “How might we…?” question is easy to start writing from.",
            "Set a timer for 5–10 minutes and have everyone write sticky notes silently and alone (10 minutes). One idea per note, no judging.",
            "Put the notes up without names (5 minutes). When reading them out, do not say whose idea it is.",
            "Group similar ideas and ask questions only about unclear ones (5 minutes). Do not debate which is better yet.",
            "Have everyone vote with a few votes each, without seeing others' votes (5 minutes). Discuss the ideas with the most votes and pick one.",
          ],
        },
        {
          kind: "paragraph",
          text: "The key is to put writing time and a vote before discussion. When discussion comes first, the first idea spoken tends to become the reference point.",
        },
      ],
    },
    {
      id: "anonymous",
      heading: "What changes when names are hidden",
      blocks: [
        {
          kind: "paragraph",
          text: "In an experiment on computer-supported idea generation, groups where comments were anonymous and a critical voice was present produced the most original solutions (Connolly, Jessup & Valacich, 1990). In the same study, identified groups with only supportive comments were the most satisfied but produced the fewest original solutions. When you cannot see who wrote an idea, it is easier to compare ideas on their merits instead of by status.",
        },
        {
          kind: "paragraph",
          text: "On the other hand, hiding names makes it harder to ask about the context behind an idea. Hide names while collecting and comparing ideas, then ask “Whoever wrote this—what situation did you have in mind?” after you decide. That way you get both.",
        },
      ],
    },
    {
      id: "online",
      heading: "Tips for online brainstorming",
      blocks: [
        {
          kind: "list",
          items: [
            "Do not require cameras. Tell people it is fine to look away from the screen while they think.",
            "Instead of going around one by one in chat or out loud, use a space where everyone can write at once, such as a sticky-note board.",
            "Hide votes until everyone has voted. Visible early votes pull others toward them.",
            "Do not let the same person always speak first. If you facilitate, share your own ideas last.",
          ],
        },
      ],
    },
    {
      id: "idea-boost",
      heading: "Idea Boost builds in all three",
      blocks: [
        {
          kind: "paragraph",
          text: "Idea Boost is a web app that takes a team from problems to a question to one idea, guiding the process above with on-screen guides and timers.",
        },
        {
          kind: "list",
          items: [
            "Write alone first: while you write, your notes are private—nobody else sees them until you share.",
            "No names: sticky notes do not show the author's name; authors are told apart by color.",
            "Decide by vote: without seeing others' votes, everyone places one “Top pick!” vote on the idea they most want to push and three votes on ideas likely to be valuable to others, then the team picks one.",
          ],
        },
        {
          kind: "paragraph",
          text: "In the sharing step, people present their own notes one at a time, so everyone gets a turn. The presenter's name is shown at that point, so it is not fully anonymous; once on the board, notes do not show names. Anyone can pause the move to the next step with a “Wait!” button that does not show who pressed it.",
        },
      ],
    },
  ],
  faq: [
    {
      question: "How do I encourage quiet team members in a brainstorm?",
      answer:
        "Rather than calling on them by name, give everyone time to write alone in silence. If the ideas are then shared without names, ideas from people who dislike speaking up get the same space as everyone else's.",
    },
    {
      question: "Won't anonymous ideas be less responsible?",
      answer:
        "While generating, a larger number of ideas—including a few silly ones—gives you more to choose from. You narrow them down with a vote and criteria, so hiding names does not lower the quality of the decision.",
    },
    {
      question: "Is participation worse in online brainstorming?",
      answer:
        "Taking turns is harder and facial cues are harder to read, so discussion-only sessions skew more easily. With a sticky-note board everyone can write on at once and a hidden vote, everyone can contribute online too.",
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
      label:
        "Connolly, Jessup & Valacich (1990) Effects of Anonymity and Evaluative Tone on Idea Generation in Computer-Mediated Groups",
      url: "https://doi.org/10.1287/mnsc.36.6.689",
    },
  ],
  related: [
    "brainstorming",
    "brainstorming-rules",
    "idea-voting",
    "online-icebreaker",
    "design-sprint-ai",
  ],
};
