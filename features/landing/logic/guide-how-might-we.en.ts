import type { Guide } from "./guide-types";

const IDEO_HMW = {
  label: "IDEO Design Kit — How Might We",
  url: "https://www.designkit.org/methods/how-might-we.html",
};

export const howMightWeGuideEn: Guide = {
  slug: "how-might-we",
  title: "How Might We Questions: Template, Examples & Tips | Idea Boost",
  heading:
    "How Might We (HMW) questions: what they are, a template, and examples",
  description:
    "How Might We questions turn a problem into an open question a team can brainstorm. A copyable HMW template, 3 steps, examples, and common mistakes.",
  summary:
    "A How Might We (HMW) question is a short, open question that starts with “How might we…?” and turns a problem into an opportunity a team can brainstorm on. “How” assumes a solution exists, “might” leaves room for many answers, and “we” makes it a team effort. To write one: (1) describe whose problem it is and when it happens in one sentence, (2) describe what they want instead and phrase it as “How might we help [who] [do what] when [situation]?”, and (3) check that it is neither too broad nor too narrow and does not contain a solution.",
  keywords: [
    "how might we questions",
    "how might we template",
    "HMW statement",
  ],
  datePublished: "2026-11-28",
  dateModified: "2026-12-10",
  sections: [
    {
      id: "what",
      heading: "What is a How Might We question?",
      blocks: [
        {
          kind: "paragraph",
          text: "“How Might We” started at Procter & Gamble in the 1970s and spread through the design firm IDEO. A 2012 Harvard Business Review article described it as a phrase used at Google, Facebook, and IDEO.",
        },
        {
          kind: "paragraph",
          text: "Each word does a job. “How” assumes there is an answer. “Might” says there could be many answers. “We” makes it a team effort. Looking at a problem tends to surface reasons it cannot be solved; asking a question switches the team into looking for answers.",
        },
        {
          kind: "paragraph",
          text: "“HMW question,” “HMW statement,” and “How Might We prompt” all mean the same thing. Design teams usually write them on sticky notes, one question per note.",
        },
      ],
    },
    {
      id: "when",
      heading: "When to use How Might We questions",
      blocks: [
        {
          kind: "paragraph",
          text: "Use HMW questions in the gap between understanding a problem and generating ideas. In design thinking, that is the moment you move from define to ideate: you have observed users or collected complaints, and you want the whole team to brainstorm toward the same target.",
        },
        {
          kind: "list",
          items: [
            "After user interviews or research: turn each insight or pain point into one or more HMW questions.",
            "In a design sprint: on Monday, everyone writes HMW notes while listening to experts, then the team groups them and votes on the most useful ones.",
            "At the start of a hackathon or class project: agree on one HMW question before anyone pitches a product.",
            "When a meeting is stuck on complaints: reframe the complaint as an HMW question to shift the room from blame to ideas.",
          ],
        },
        {
          kind: "paragraph",
          text: "HMW questions are less useful when the answer is already known and you only need to execute, or when you do not yet understand who has the problem. Do the research first.",
        },
      ],
    },
    {
      id: "template",
      heading: "How Might We template you can copy",
      blocks: [
        {
          kind: "paragraph",
          text: "A good HMW question names three things: who has the problem, the situation where it shows up, and what they want instead. Fill in the brackets and read the question aloud. If it sounds like a task you could hand to a team, it works.",
        },
        {
          kind: "example",
          label: "HMW templates",
          items: [
            {
              label: "Basic",
              text: "How might we help [who] [do what they want] when [situation]?",
            },
            {
              label: "With an outcome",
              text: "How might we [verb] for [who] so that [outcome they care about]?",
            },
            {
              label: "From a research insight",
              text: "[Who] needs a way to [need] because [insight]. → How might we [meet that need] for [who]?",
            },
          ],
        },
        {
          kind: "example",
          label: "Filled-in example",
          items: [
            {
              label: "Insight",
              text: "First-year students skip office hours because they think their questions are too basic",
            },
            {
              label: "HMW question",
              text: "How might we help first-year students ask “basic” questions without feeling judged?",
            },
          ],
        },
      ],
    },
    {
      id: "steps",
      heading: "How to write an HMW question in 3 steps",
      blocks: [
        {
          kind: "list",
          ordered: true,
          items: [
            "Describe the problem in one sentence: who, in what situation, struggles with what.",
            "Describe what that person wants instead, and phrase it as “How might we…?”",
            "Check the scope. A good rule of thumb: you can think of five or more ideas, and there is no single obvious answer.",
          ],
        },
        {
          kind: "example",
          label: "Example",
          items: [
            {
              label: "Problem",
              text: "In group projects, the same people always do the talking",
            },
            {
              label: "Desired state",
              text: "Everyone shares their thinking before the discussion",
            },
            {
              label: "HMW question",
              text: "How might we make it easy for everyone to share ideas in a group discussion?",
            },
          ],
        },
      ],
    },
    {
      id: "examples",
      heading: "How Might We examples",
      blocks: [
        {
          kind: "paragraph",
          text: "Everyday problems turned into HMW questions. Each one invites several different ideas. For 30 more, each rewritten from a weak version to a better one, see the How Might We statement examples guide linked below.",
        },
        {
          kind: "table",
          caption: "Problems and How Might We questions",
          head: ["Problem", "How Might We question"],
          rows: [
            [
              "New club members stop showing up after a few weeks",
              "How might we help new members enjoy their first month?",
            ],
            [
              "Our team can never find a time to meet",
              "How might we make progress on decisions without everyone in the same meeting?",
            ],
            [
              "Students are afraid to ask questions in class",
              "How might we make it comfortable to ask questions during class?",
            ],
            [
              "Choosing what to wear takes too long in the morning",
              "How might we help people pick an outfit without second-guessing?",
            ],
            [
              "The cafeteria line eats up most of the lunch break",
              "How might we give students an unhurried lunch even when it is busy?",
            ],
            [
              "New hires take months to feel productive",
              "How might we help new hires make a real contribution in their first week?",
            ],
            [
              "Customers abandon the sign-up form halfway",
              "How might we make signing up feel effortless for first-time visitors?",
            ],
            [
              "Remote teammates rarely talk outside of meetings",
              "How might we create casual moments for a remote team?",
            ],
          ],
        },
      ],
    },
    {
      id: "scope",
      heading: "Fixing HMW questions that are too broad or too narrow",
      blocks: [
        {
          kind: "paragraph",
          text: "If the question is too broad, nobody knows where to start. If it is too narrow, a solution is already baked in and there is only one answer. Look for the middle ground.",
        },
        {
          kind: "example",
          label: "Cafeteria example",
          items: [
            {
              label: "Too broad",
              text: "How might we make lunch break better?",
            },
            {
              label: "Too narrow (solution built in)",
              text: "How might we add a second ticket machine?",
            },
            {
              label: "Just right",
              text: "How might we give students an unhurried lunch even when it is busy?",
            },
          ],
        },
        {
          kind: "paragraph",
          text: "When a question is too broad, add “for whom” and “in what situation.” When it is too narrow, ask “Why do we want that?” and turn the answer into the question.",
        },
      ],
    },
    {
      id: "checklist",
      heading: "Checklist for a good How Might We question",
      blocks: [
        {
          kind: "list",
          items: [
            "It comes from a problem you actually saw or heard",
            "It contains no solution (no “build an app” or “send a notification”)",
            "It describes the desired state in positive terms (“be able to…” rather than “reduce” or “prevent”)",
            "It is broad enough to produce five or more ideas",
            "Everyone on the team wants to answer it",
          ],
        },
      ],
    },
    {
      id: "mistakes",
      heading: "Common HMW mistakes and how to fix them",
      blocks: [
        {
          kind: "table",
          caption: "Common mistakes and fixes",
          head: ["Mistake", "Fix"],
          rows: [
            [
              "How might we build a study app? (the solution is decided)",
              "Ask whose problem the app would solve and make that the question",
            ],
            [
              "How might we prevent people from being late? (negative framing)",
              "Describe the desired state: How might we help people leave home with time to spare?",
            ],
            [
              "How might we make classes, clubs, and part-time jobs all go well? (too many problems)",
              "Pick one problem and split the rest into separate questions",
            ],
            [
              "How might we end loneliness in the world? (too big)",
              "Bring it closer to a real situation: How might we help a transfer student start conversations in class?",
            ],
          ],
        },
      ],
    },
    {
      id: "choose",
      heading: "Choosing one HMW question as a team",
      blocks: [
        {
          kind: "list",
          ordered: true,
          items: [
            "From the same problem, each person writes two or three questions alone (5 minutes).",
            "Read them out in turn and group similar ones.",
            "Vote for the questions you would most like to answer.",
            "Discuss the top questions and choose one.",
          ],
        },
        {
          kind: "paragraph",
          text: "Writing alone first keeps everyone from copying the first person's wording, so you get questions from different angles.",
        },
      ],
    },
  ],
  faq: [
    {
      question: "How do you write a How Might We question? Any examples?",
      answer:
        "Describe whose problem it is and when it happens in one sentence, then rephrase what they want instead as “How might we help [who] [do what] when [situation]?” For example: “How might we help first-year students ask ‘basic’ questions without feeling judged?” Finally, check that it is neither too broad nor too narrow and does not contain a solution. In Idea Boost, everyone writes HMW questions from the shared problems and the team votes on one.",
    },
    {
      question: "What does the “might” in How Might We mean?",
      answer:
        "It signals possibility: there is no single right answer, and the team is free to explore many.",
    },
    {
      question: "How many HMW questions should we write?",
      answer:
        "For team work, have each person write two or three and then narrow to one. Small differences in wording often reveal the best question.",
    },
    {
      question: "What comes after the How Might We question?",
      answer:
        "Brainstorm answers to it: write ideas alone, then share and build on them. When you have enough ideas, dot vote and discuss to pick one.",
    },
    {
      question: "Is an HMW statement the same as a problem statement?",
      answer:
        "Not quite. A problem statement describes the problem (who struggles with what, and why). An HMW question takes that problem and asks it as an open question, so the team can start generating ideas. Write the problem statement first, then turn it into one or more HMW questions.",
    },
    {
      question: "Where does “How Might We” come from?",
      answer:
        "Nielsen Norman Group traces the format to Procter & Gamble in the 1970s; the design firm IDEO adopted it and helped spread it. A 2012 Harvard Business Review article described it as a phrase used at Google, Facebook, and IDEO.",
    },
    {
      question: "Can I use HMW questions on my own?",
      answer:
        "Yes. Write three versions of the question at different scopes, pick the one that gives you the most ideas in five minutes, and brainstorm on it. Working alone, it helps to set a timer so you do not stop at the first idea.",
    },
  ],
  sources: [
    {
      label:
        "Nielsen Norman Group — Using “How Might We” Questions to Ideate on the Right Problems",
      url: "https://www.nngroup.com/articles/how-might-we-questions/",
    },
    IDEO_HMW,
    {
      label: "Harvard Business Review — The Secret Phrase Top Innovators Use",
      url: "https://hbr.org/2012/09/the-secret-phrase-top-innovato",
    },
  ],
  howTo: { sectionId: "steps", totalTime: "PT15M" },
  related: [
    "how-might-we-examples",
    "brainstorming",
    "idea-voting",
    "design-sprint",
    "lightning-decision-jam",
    "hackathon-idea",
  ],
};
