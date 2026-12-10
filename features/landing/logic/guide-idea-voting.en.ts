import type { Guide } from "./guide-types";

const GV_SPRINT = {
  label: "GV — The Design Sprint",
  url: "https://www.gv.com/sprint/",
};

export const ideaVotingGuideEn: Guide = {
  slug: "idea-voting",
  title: "Dot Voting: How to Pick One Idea as a Team | Idea Boost",
  heading: "Dot voting: how to narrow down ideas and pick one as a team",
  description:
    "How dot voting works: why to vote without seeing others' votes, how many dots to give, what to do with a tie, and how to pick the final idea.",
  summary:
    "Dot voting is a quick way for a team to see where everyone stands before discussing ideas. Each person gets a fixed number of votes, everyone votes at the same time without seeing others' votes, and the team uses the result as input for a discussion that picks one idea. Splitting votes into two kinds, “I want to build this” and “people need this,” lets you weigh both the team's enthusiasm and real demand.",
  keywords: ["dot voting", "how to prioritize ideas", "dot voting rules"],
  datePublished: "2026-11-28",
  dateModified: "2026-12-10",
  sections: [
    {
      id: "dot-voting",
      heading: "What is dot voting?",
      blocks: [
        {
          kind: "paragraph",
          text: "In dot voting, each person gets a few votes, often round stickers, and places them on the ideas they like best. It makes everyone's view visible in minutes and keeps the most talkative people from deciding alone. GV's design sprint also has people vote silently before any discussion.",
        },
      ],
    },
    {
      id: "steps",
      heading: "How to run dot voting",
      blocks: [
        {
          kind: "list",
          ordered: true,
          items: [
            "Put all candidate ideas where everyone can see them and group duplicates.",
            "Agree on what you are voting for (for example, “want to build” and “people need it”).",
            "Decide how many dots each person gets: 3 to 5 is typical, more if there are many ideas.",
            "Everyone votes at the same time without seeing others' votes.",
            "Look at where the votes landed and explain why you voted that way.",
            "Use the discussion to choose one idea as a team.",
          ],
        },
      ],
    },
    {
      id: "blind",
      heading: "Why vote without seeing other votes",
      blocks: [
        {
          kind: "paragraph",
          text: "When early votes are visible, people tend to follow them. The first few votes set the direction, and people who preferred other ideas never show it. When everyone votes at once, each person's own judgment stays in the result.",
        },
        {
          kind: "list",
          items: [
            "In person, have everyone note their picks privately first, then place dots together",
            "Online, use a tool that hides votes until voting ends",
          ],
        },
      ],
    },
    {
      id: "two-votes",
      heading: "Two kinds of votes: “want to build” and “people need it”",
      blocks: [
        {
          kind: "paragraph",
          text: "With a single kind of vote, ideas the team wants to build get mixed up with ideas people actually need. Two kinds of votes show why an idea was chosen. Idea Boost uses these two stickers when voting on ideas:",
        },
        {
          kind: "list",
          items: [
            "Top pick (want to build): 1 vote per person, for the idea you strongly relate to and want to work on",
            "High potential: 3 votes per person, for ideas that could be valuable to people beyond you (you can stack them on one idea)",
          ],
        },
        {
          kind: "table",
          caption: "How to read the two kinds of votes",
          head: ["Vote pattern", "What it means"],
          rows: [
            ["Many of both", "Strongest candidate. Start the discussion here"],
            [
              "Mostly top picks",
              "The team is excited. Check that real people need it",
            ],
            [
              "Mostly high potential",
              "Likely needed. Check the team wants to build it to the end",
            ],
            [
              "Few of either",
              "Set it aside. Only check whether it could combine with another idea",
            ],
          ],
        },
      ],
    },
    {
      id: "split",
      heading: "What to do when the vote is split",
      blocks: [
        {
          kind: "list",
          items: [
            "Narrow to the top two or three, and give each idea's voters one minute to make their case",
            "See whether two ideas can be combined",
            "Compare the finalists against the criteria below, one at a time",
            "If still tied, vote again on the finalists only",
          ],
        },
      ],
    },
    {
      id: "criteria",
      heading: "Criteria for choosing the final idea",
      blocks: [
        {
          kind: "list",
          items: [
            "You can say in one sentence whose problem it solves",
            "It answers the question you started with (How might we…?)",
            "You can bring one key moment to life in the time you have",
            "Everyone on the team wants to build it",
          ],
        },
      ],
    },
  ],
  faq: [
    {
      question: "How do you narrow down ideas with dot voting?",
      answer:
        "Lay out the candidate ideas, give each person three to five votes, have everyone vote at the same time without seeing others' votes, then discuss the result and pick one. Agree on the criteria first (for example, “want to build” or “people need it”) so the votes mean the same thing. In Idea Boost, everyone votes without seeing others' votes, with two kinds of votes for those two criteria.",
    },
    {
      question: "Can I vote for my own idea?",
      answer:
        "Yes. Wanting to champion your own idea is useful information. If it worries the team, agree beforehand not to vote for your own ideas.",
    },
    {
      question: "How many dots should each person get?",
      answer:
        "Three to five is typical, with more when there are many ideas. Too many dots spread across everything; too few make ideas hard to compare.",
    },
    {
      question: "Can people put several dots on the same idea?",
      answer:
        "It depends on your rules. Allowing it lets people show strong support. Decide as a team before you start.",
    },
  ],
  sources: [
    GV_SPRINT,
    {
      label: "Dot-voting (Wikipedia)",
      url: "https://en.wikipedia.org/wiki/Dot-voting",
    },
  ],
  howTo: { sectionId: "steps" },
  related: [
    "brainstorming",
    "how-might-we",
    "hackathon-idea",
    "lightning-decision-jam",
    "idea-evaluation",
    "brainstorming-participation",
  ],
};
