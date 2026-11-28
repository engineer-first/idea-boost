import type { Guide } from "./guide-types";

// 英語版の解説（/en/guides）。日本語版と同じ slug で、英語圏で探される言葉に合わせて書く。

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
  dateModified: "2026-11-28",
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
  related: ["how-might-we", "idea-voting", "design-sprint", "brainstorming"],
};

export const howMightWeGuideEn: Guide = {
  slug: "how-might-we",
  title: "How Might We Examples: How to Write HMW Questions | Idea Boost",
  heading: "How Might We examples: how to write HMW questions that spark ideas",
  description:
    "How Might We examples, plus a simple way to write HMW questions: reframe a problem, fix questions that are too broad or too narrow, and check them.",
  summary:
    "A How Might We (HMW) question reframes a problem as “How might we…?” so a team can brainstorm in the same direction. To write one: (1) describe whose problem it is and when it happens in one sentence, (2) describe what they want instead and phrase it as “How might we…?”, and (3) check that it is neither too broad nor too narrow and does not contain a solution.",
  keywords: [
    "how might we examples",
    "how might we questions",
    "HMW statement",
  ],
  datePublished: "2026-11-28",
  dateModified: "2026-11-28",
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
          text: "Everyday problems turned into HMW questions. Each one invites several different ideas.",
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
  related: ["brainstorming", "idea-voting", "hackathon-idea", "design-sprint"],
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
  related: ["how-might-we", "hackathon-idea", "idea-voting", "brainstorming"],
};

export const brainstormingGuideEn: Guide = {
  slug: "brainstorming",
  title: "How to Run a Brainstorming Session That Works | Idea Boost",
  heading: "How to run a brainstorming session: write silently, then talk",
  description:
    "How to run a brainstorming session that gets more ideas: the four rules, why talking out loud reduces ideas, and a write-first process for everyone.",
  summary:
    "Brainstorming is a group technique for generating many ideas without criticism. But research shows that when groups brainstorm out loud, waiting for a turn to speak reduces the number of ideas. To run a session that works, have everyone write ideas silently first, then share in turns and build on each other's ideas.",
  keywords: [
    "how to run a brainstorming session",
    "brainstorming rules",
    "brainwriting",
  ],
  datePublished: "2026-11-28",
  dateModified: "2026-11-28",
  sections: [
    {
      id: "rules",
      heading: "The four rules of brainstorming",
      blocks: [
        {
          kind: "paragraph",
          text: "Advertising executive Alex Osborn popularized brainstorming in books such as Applied Imagination (1953). His four rules are still the standard:",
        },
        {
          kind: "list",
          items: [
            "Defer judgment: do not evaluate ideas until the session is over",
            "Go for quantity: the more ideas, the better the odds of a good one",
            "Welcome wild ideas: unusual ideas are encouraged",
            "Combine and improve: build on other people's ideas",
          ],
        },
      ],
    },
    {
      id: "why-fail",
      heading: "Why brainstorming out loud underperforms",
      blocks: [
        {
          kind: "paragraph",
          text: "Even when groups follow the rules, a meta-analysis of many studies found that groups brainstorming out loud produce fewer ideas than the same number of people working alone and pooling their ideas (Mullen, Johnson & Salas, 1991).",
        },
        {
          kind: "list",
          items: [
            "Production blocking: while someone else is talking, you cannot speak, and you forget ideas while you wait. Diehl & Stroebe (1987) showed this is the main reason ideas are lost.",
          ],
        },
        {
          kind: "paragraph",
          text: "People also say that participants hold back ideas they fear will sound silly, and that groups drift toward the first or loudest idea.",
        },
      ],
    },
    {
      id: "steps",
      heading: "A write-first brainstorming session, step by step",
      blocks: [
        {
          kind: "list",
          ordered: true,
          items: [
            "Turn the topic into a “How might we…?” question and put it where everyone can see it.",
            "Without talking, everyone writes ideas on sticky notes, one idea per note. Use a timer and do not judge.",
            "Go around the group: each person shares their notes and explains them. Questions are fine; criticism is not.",
            "Build on what was shared: combine ideas or come at them from a new angle.",
          ],
        },
        {
          kind: "paragraph",
          text: "The silent writing step is close to brainwriting, where people generate ideas on paper instead of out loud. Everyone writes at the same time, so nobody waits for a turn, and quieter people contribute as much as anyone.",
        },
      ],
    },
    {
      id: "tips",
      heading: "Brainstorming techniques for when ideas dry up",
      blocks: [
        {
          kind: "list",
          items: [
            "Ask a question: “How might we…?” is easier to answer than “Any ideas?”",
            "Change the angle: a different situation? a different person? the opposite? how does another industry handle it?",
            "Add a constraint: “with no budget” or “without a phone” forces new directions",
            "Use a timer: short, timed rounds help people write before they second-guess",
          ],
        },
      ],
    },
    {
      id: "next",
      heading: "After the brainstorming session",
      blocks: [
        {
          kind: "paragraph",
          text: "Once ideas are out, narrow them down before debating them: have everyone vote without seeing other votes. The dot voting guide explains how.",
        },
      ],
    },
  ],
  faq: [
    {
      question: "How many people should be in a brainstorming session?",
      answer:
        "There is no fixed number. With a silent writing step, larger groups still avoid waiting for turns and everyone's ideas get out.",
    },
    {
      question: "Can you brainstorm online?",
      answer:
        "Yes. Use a tool with shared sticky notes: write on your own screen, then share in turns. In Idea Boost, sticky notes stay visible only to you until you share them, which makes silent writing easy.",
    },
    {
      question: "What is brainwriting?",
      answer:
        "A method where people write ideas instead of saying them. Sheets are passed around and each person adds to the previous ideas. Its strength is that everyone can think at the same time.",
    },
  ],
  sources: [
    {
      label:
        "Mullen, Johnson & Salas (1991) Productivity Loss in Brainstorming Groups: A Meta-Analytic Integration",
      url: "https://doi.org/10.1207/s15324834basp1201_1",
    },
    DIEHL_STROEBE,
    {
      label:
        "Osborn, A. F. Applied Imagination (1957 edition, Internet Archive)",
      url: "https://archive.org/details/appliedimaginati00osbo",
    },
  ],
  related: ["idea-voting", "how-might-we", "hackathon-idea"],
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
  dateModified: "2026-11-28",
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
  related: ["brainstorming", "how-might-we", "hackathon-idea"],
};
