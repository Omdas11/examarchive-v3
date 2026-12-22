export interface GuideSection {
  heading: string;
  paragraphs: string[];
}

export interface Guide {
  slug: string;
  title: string;
  department: string;
  excerpt: string;
  sections: GuideSection[];
}

export const GUIDES: Guide[] = [
  {
    slug: "how-to-use-previous-year-papers",
    title: "How to Use Previous Year Papers Without Just Memorizing Answers",
    department: "General",
    excerpt:
      "Turn a timed attempt into a revision list. Separate gaps in knowledge from calculation mistakes and time pressure, then practise each one differently.",
    sections: [
      {
        heading: "Attempt before you revise",
        paragraphs: [
          "Pick one paper from a year you have not studied yet, set the same time the real exam gives you, and write full answers on paper, not in your head. The point is not the score. The point is to find out, in one sitting, which topics you can actually produce under pressure and which ones only look familiar when you read them.",
          "Mark the paper the next day, not immediately. Use a different colour for three kinds of mistakes: facts you did not know, methods you knew but applied wrongly, and answers you knew but could not finish in time. Those three need three different fixes, and revising everything equally wastes the week before the exam.",
        ],
      },
      {
        heading: "Turn one paper into a study list",
        paragraphs: [
          "Put a current syllabus beside your marked paper. For each lost mark, write the topic and the first step that went wrong. If three questions failed at the same step, practise it first. Keep a separate list of units the paper did not test so you still revise them.",
          "For each topic on that list, do one thing: solve one new question on it without notes, then explain the solution aloud in two or three sentences, as if to a classmate. If you cannot explain it, you have not learned it yet, even if you recognise it on the page.",
        ],
      },
      {
        heading: "What not to do",
        paragraphs: [
          "Do not read a paper and its answers together and call that practice. Reading an answer feels like understanding, but in the exam hall there is no answer to read. Do not collect fifty papers and attempt none of them. Five papers attempted properly teach more than fifty papers skimmed.",
          "Do not trust a paper alone for the syllabus. Papers show what was asked, not what will be asked. Always check the current syllabus for your course, and treat a paper as a sample of the syllabus, not a replacement for it.",
        ],
      },
    ],
  },
  {
    slug: "physics-fyug-preparation",
    title: "How to Prepare for FYUG Physics: Mechanics, Electricity, and Modern Physics",
    department: "Physics",
    excerpt:
      "Physics exams reward method over memory. Learn the derivation once, practise the standard problem types, and keep a short list of units, limits, and approximations you actually use.",
    sections: [
      {
        heading: "Start from the derivation, not the formula sheet",
        paragraphs: [
          "In mechanics and electricity, most questions are the same few ideas with different numbers: conservation of energy and momentum, rotational motion, electric fields from symmetry, and circuits with capacitors and inductors. If you can derive the result once, slowly, you can rebuild it in the exam even if you forget the final formula.",
          "Keep a derivation notebook, one page per idea. Write the starting point, the assumption, and the step where most students go wrong. For example, in rotational problems the mistake is usually the choice of axis, and in Gauss law problems it is the choice of surface, not the integral itself.",
        ],
      },
      {
        heading: "Practise by problem type, not by chapter",
        paragraphs: [
          "After you finish a chapter, sort its previous year questions into types: find the field, find the potential, find the time period, find the current as a function of time. Practise one type at a time until the first step is automatic, then mix the types. Mixed practice is closer to a real paper, where no one tells you which chapter a question came from.",
          "In modern physics, focus on the physical meaning behind the equations: what a wave function tells you, why energy levels are discrete, and what a measurement changes. Questions that only ask you to substitute numbers are rare; questions that ask what a result means are common.",
        ],
      },
      {
        heading: "Units, limits, and checking",
        paragraphs: [
          "Before you submit an answer, check its units and its limiting case. If a formula for a pendulum gives a period that does not depend on length, something is wrong, however neat the algebra looked. A thirty-second check like this saves more marks than a last-minute extra question.",
          "In the final week, do not start a new topic. Re-solve the ten problems you got wrong earlier, from scratch, and re-derive the five formulas you keep forgetting. That is the highest-value revision for physics.",
        ],
      },
      {
        heading: "Worked example · time a small oscillation",
        paragraphs: [
          "A simple pendulum has length 0.81 m. Estimate the time for ten small oscillations at g = 9.8 m/s². Start from T = 2π√(L/g). The ratio L/g is about 0.08265 s², giving a period of 1.81 s. Ten periods take about 18.1 s.",
          "If you quadruple the length, the period doubles. Check that prediction against your formula before substituting numbers. For a large initial angle the small-angle approximation loses accuracy.",
        ],
      },
    ],
  },
  {
    slug: "chemistry-fyug-preparation",
    title: "How to Prepare for FYUG Chemistry: Organic, Inorganic, and Physical",
    department: "Chemistry",
    excerpt:
      "Chemistry splits into three different skills: mechanisms in organic, trends in inorganic, and calculations in physical. Study them differently, and do not let one weak branch drag down the other two.",
    sections: [
      {
        heading: "Organic: learn mechanisms, not reactions one by one",
        paragraphs: [
          "Organic chemistry becomes manageable when you stop memorising each reaction as a separate fact. Most reactions are a nucleophile attacking an electrophile, a leaving group leaving, or a proton moving. If you can draw the electron flow for one example, you can usually work out a new example in the same family.",
          "Make a mechanism map, not a reaction list. For each major family, write the starting material, the reagent, the intermediate, and the product, and note the one condition that changes the outcome, such as temperature, solvent, or catalyst. Exam questions often change exactly that one condition.",
        ],
      },
      {
        heading: "Inorganic: trends beat lists",
        paragraphs: [
          "Inorganic questions often test whether you understand a trend and its exception, for example why atomic size, ionisation energy, or oxidising power changes across a period and down a group, and where the trend breaks. Learn the reason for the trend, then the exception becomes a fact you can explain, not a fact you must memorise in isolation.",
          "For coordination chemistry, practise naming, geometry, and magnetic behaviour together. A question that asks for all three is really one question, and getting the geometry wrong usually makes the other two wrong as well.",
        ],
      },
      {
        heading: "Physical: practise the calculation until it is routine",
        paragraphs: [
          "Physical chemistry is where marks are most predictable, because the questions follow standard methods: thermodynamics, kinetics, electrochemistry, and solutions. Work through previous year numericals with units at every step, and keep a list of constants and their units on one page.",
          "If a numerical answer looks wrong, check the units first, then the power of ten, then the sign. Most lost marks in physical chemistry are arithmetic and unit errors, not concept errors.",
        ],
      },
      {
        heading: "Worked example · compress an ideal gas",
        paragraphs: [
          "A fixed amount of ideal gas occupies 3.0 L at 100 kPa and 300 K. Its volume falls to 2.0 L and its temperature rises to 360 K. What pressure should you expect? Both changes raise the pressure, so predict a value above 100 kPa first.",
          "For fixed amount, PV/T stays constant. Multiply 100 kPa by the volume ratio 3.0/2.0 and the temperature ratio 360/300. The result is 180 kPa. A result of 150 kPa accounts for compression alone. Always use absolute temperatures for this ratio.",
        ],
      },
    ],
  },
  {
    slug: "mathematics-fyug-preparation",
    title: "How to Prepare for FYUG Mathematics: Proof, Calculation, and Practice",
    department: "Mathematics",
    excerpt:
      "Mathematics exams test whether you can build a solution, not whether you have seen it before. Practise writing full solutions, with every step justified, and keep a list of the theorems you actually use.",
    sections: [
      {
        heading: "Write full solutions, even in practice",
        paragraphs: [
          "In practice, it is tempting to stop when you know the idea and skip the algebra. In the exam, the algebra is where the marks are, and where mistakes happen. Write every step, state which theorem or property you are using, and finish with a sentence that answers the question as asked.",
          "After solving a problem, read your solution as a marker would. Is each step justified? Is there a gap where you assumed something you did not prove? Those gaps are exactly what loses marks, even when the final answer is right.",
        ],
      },
      {
        heading: "Keep a theorem list, not a formula list",
        paragraphs: [
          "For each theorem, write its exact statement, its hypotheses, and one example where it fails if a hypothesis is dropped. Many exam questions test the hypotheses, not the conclusion. Knowing a theorem without its conditions is half a theorem.",
          "Revisit that list every week. A theorem you cannot state precisely after a week is a theorem you need to practise with, not just re-read.",
        ],
      },
      {
        heading: "Use previous papers to find your weak method",
        paragraphs: [
          "Sort previous year questions by method: induction, contradiction, epsilon-delta argument, matrix reduction, integration technique. Your weak method, not your weak chapter, is what to practise next, because the same method appears in many chapters.",
          "In the last week, re-solve the problems you got wrong the first time, without looking at your old solution. A problem you can solve twice, a week apart, is a problem you own.",
        ],
      },
      {
        heading: "Worked example · test Rolle’s theorem",
        paragraphs: [
          "Take f(x) = |x| on [−1, 1]. The endpoint values agree and the function is continuous. Does the derivative vanish somewhere inside the interval? For negative x the derivative is −1 and for positive x it is 1. At zero the two one-sided derivatives disagree.",
          "Differentiability fails at zero, so Rolle’s theorem does not apply. Now replace |x| by x² and repeat the test. The hypotheses hold and f′(0) = 0.",
        ],
      },
    ],
  },
];
export const MORE_GUIDES: Guide[] = [
  {
    slug: "english-literature-preparation",
    title: "How to Prepare for English Literature: Reading, Argument, and Evidence",
    department: "English",
    excerpt:
      "Literature answers are arguments, not summaries. State a reading, support it with short, exact evidence from the text, and explain why that evidence supports your point.",
    sections: [
      {
        heading: "Read for argument, not for plot",
        paragraphs: [
          "When you read a poem, play, or novel for an exam, mark three things: a pattern that repeats, a moment where something changes, and a line you could quote in an answer. Plot summary alone earns few marks. A reading that connects those three things earns most of them.",
          "Before you write, decide your answer in one sentence. For example: this poem presents memory as unreliable, not as comforting. Every paragraph after that should support that sentence, or challenge it and explain why the challenge fails. An answer without a central sentence usually wanders.",
        ],
      },
      {
        heading: "Quote short, explain long",
        paragraphs: [
          "Quote two or three words, or one short line, and then spend most of your paragraph explaining what those words do. A long quotation with no explanation tells the marker you found the line, not that you understood it. The explanation is the mark.",
          "Practise by taking one past question and writing only the opening paragraph and one body paragraph, timed. If those two paragraphs make a clear argument, the rest of the answer will follow. If they do not, more writing will not fix it.",
        ],
      },
      {
        heading: "Use context, do not dump it",
        paragraphs: [
          "Historical and biographical context helps only when it changes how we read a specific passage. Mention context in the sentence where it matters, and tie it back to the text immediately. A paragraph of context with no text in it reads like a history answer, not a literature answer.",
        ],
      },
      {
        heading: "Close reading exercise · a change of subject",
        paragraphs: [
          "Take this invented two-line passage. “I counted the empty chairs. By dusk the chairs were counting me.” What changes between the sentences? The observer becomes the object of observation. Moving the chairs into the grammatical subject position gives them an unsettling agency.",
          "Try a different reading. The counting could suggest waiting for absent people. Support this by pointing to the empty seats and the passage of time. A claim about precisely who is missing would need more evidence.",
        ],
      },
    ],
  },
  {
    slug: "history-preparation",
    title: "How to Prepare for History: Causes, Evidence, and Argument",
    department: "History",
    excerpt:
      "History answers need causes, not just events in order. Practise explaining why something happened, what evidence supports that, and what a different explanation would miss.",
    sections: [
      {
        heading: "Build timelines with causes attached",
        paragraphs: [
          "A timeline that only lists dates is a list, not an understanding. For each major event, add one cause, one consequence, and one source or piece of evidence a historian would use. That turns a date into something you can write an answer about.",
          "When you revise, cover the dates and try to reconstruct the causes from memory. If you can rebuild the chain of causes, you can answer questions even when they ask about a detail you did not memorise.",
        ],
      },
      {
        heading: "Compare explanations, do not just pick one",
        paragraphs: [
          "Good history answers show that you know historians disagree. State the strongest version of each explanation, give the evidence for it, and then say which explanation fits the evidence better and why. That structure alone lifts an answer above a simple narrative.",
          "In previous year papers, look for questions that ask why, to what extent, or how far. Those words are instructions to argue and weigh evidence, not to tell the story from start to finish.",
        ],
      },
      {
        heading: "Write with evidence in every paragraph",
        paragraphs: [
          "Each paragraph should contain at least one specific fact, date, name, or quotation from a source, and a sentence explaining what it proves. A paragraph with only general claims, however well written, reads as opinion, not history.",
        ],
      },
      {
        heading: "Source exercise · when two accounts disagree",
        paragraphs: [
          "Imagine a council report describes an increase in school enrolment while a teacher’s diary describes empty benches. Before choosing a more reliable account, check the dates, the district and whether the report counts registrations or daily attendance.",
          "Both accounts could be accurate. A larger register can coexist with lower attendance during a harvest. Treat that explanation as a hypothesis and name the evidence that would test it, such as attendance registers for different months.",
        ],
      },
    ],
  },
  {
    slug: "political-science-preparation",
    title: "How to Prepare for Political Science: Concepts, Institutions, and Examples",
    department: "Political Science",
    excerpt:
      "Political science answers work when a concept is defined clearly, an institution is described accurately, and a current or historical example shows the concept in action.",
    sections: [
      {
        heading: "Define the concept first",
        paragraphs: [
          "Start an answer by defining the key concept in one or two sentences, in your own words. Democracy, federalism, sovereignty, and justice are not self-evident, and markers reward a precise definition before any discussion. If two thinkers define a concept differently, say so, and say which definition you are using.",
          "Keep a concept book: one page per concept, with a definition, a thinker associated with it, an example, and a criticism. That page is enough to answer most short and long questions on that concept.",
        ],
      },
      {
        heading: "Link institutions to outcomes",
        paragraphs: [
          "When you write about an institution, such as a parliament, a court, or a federal system, do not just describe its structure. Explain what that structure makes possible and what it makes difficult. A question about federalism is really a question about how power is shared, and what happens when that sharing is tested.",
          "Use examples from India and from one other country you know well. One well-chosen comparison teaches more than five vague examples.",
        ],
      },
      {
        heading: "Answer the question as asked",
        paragraphs: [
          "Political science questions often contain two parts: describe, and evaluate. Answer both, and keep them separate. A long description with no evaluation misses half the question, and an evaluation with no description has nothing to evaluate.",
        ],
      },
      {
        heading: "Worked example · seats and votes",
        paragraphs: [
          "Imagine three constituencies with 100 valid votes each and two candidates per constituency. A party gets 51, 51 and 10 votes. Under a first-past-the-post system it wins two seats despite receiving only 112 of 300 votes, about 37.3%.",
          "In an answer about representation, show both denominators. The party has two thirds of the seats. A majority of seats alone cannot tell you whether it received a majority of all votes.",
        ],
      },
    ],
  },
  {
    slug: "economics-preparation",
    title: "How to Prepare for Economics: Diagrams, Definitions, and Data",
    department: "Economics",
    excerpt:
      "Economics marks come from clear diagrams, precise definitions, and explanations that link a change to its effect step by step, not from long paragraphs alone.",
    sections: [
      {
        heading: "Draw the diagram, then write around it",
        paragraphs: [
          "For most micro and macro questions, draw the diagram first, label every axis and curve, and show the shift or movement clearly. Then write the answer as an explanation of that diagram: what changed, what moved, and what the new equilibrium means. A correct diagram with a short explanation often earns more than a long essay with no diagram.",
          "Practise drawing the ten diagrams you use most, from memory, until the labels are automatic. In the exam, a diagram you have to think hard about costs time you need for the explanation.",
        ],
      },
      {
        heading: "Explain the chain, step by step",
        paragraphs: [
          "Economics explanations are chains: a change in price leads to a change in quantity demanded, which leads to a change in revenue, and so on. Write the chain in order, one link per sentence, and do not skip a link. Skipped links are where markers find gaps.",
          "When a question asks for evaluation, give one argument for and one against, or one short-run and one long-run effect, and say which matters more in the case given. That is evaluation, not just listing points on both sides.",
        ],
      },
      {
        heading: "Use numbers carefully",
        paragraphs: [
          "If you use data or an example, give the source or the year if you know it, and do not invent precise figures. A rough, honest figure with a clear explanation is better than a precise figure that is wrong. In numerical questions, show the formula, the substitution, and the units.",
        ],
      },
      {
        heading: "Worked example · calculate an opportunity cost",
        paragraphs: [
          "Suppose a workshop can make 40 stools or 20 desks in a day. With a linear production possibility frontier and full use of resources, a desk costs two stools. Moving from 5 desks to 8 desks gives up 6 stools, taking output from 30 stools to 24.",
          "If the frontier is curved, the endpoints give an average trade-off over the whole range. To calculate the cost of the next three desks, compare the two relevant combinations directly.",
        ],
      },
    ],
  },
  {
    slug: "bengali-preparation",
    title: "How to Prepare for Bengali: Language, Literature, and Writing",
    department: "Bengali",
    excerpt:
      "Bengali exams reward clear writing, accurate language, and close reading. Practise writing short, correct answers first, then build longer arguments on that base.",
    sections: [
      {
        heading: "Writing first, length second",
        paragraphs: [
          "In language and literature answers, clarity matters more than length. Write short sentences, use the correct form of a word, and avoid repeating the same point in different words. A marker reads many answers, and a clear answer stands out immediately.",
          "Practise by rewriting one paragraph you wrote badly, in half the words, without losing the meaning. That exercise improves every other answer you write.",
        ],
      },
      {
        heading: "Read closely, quote precisely",
        paragraphs: [
          "For literature questions, quote short passages accurately and explain what they show about character, theme, or language. Do not summarise the whole story when the question asks about one passage or one character. Focus on the part the question names.",
          "Keep a notebook of quotations you can actually reproduce, with the work and the context in one line each. Ten quotations you know well are worth more than fifty you half-remember.",
        ],
      },
      {
        heading: "Use previous papers to learn the pattern",
        paragraphs: [
          "Look at five years of papers and note which types of questions repeat: explanation of a passage, character study, essay, and language questions. Practise each type separately, timed, before you mix them. That way, no type surprises you in the hall.",
        ],
      },
      {
        heading: "Close reading exercise · who is speaking?",
        paragraphs: [
          "Compare the invented sentences “আমি ফিরব” and “আমরা ফিরব”. The verb remains the same. The second sentence changes the speaker from an individual to a group. A good answer identifies the change in pronoun and then asks who belongs to that group.",
          "Write two possible contexts for the second line, one in which the listener is included and one in which the listener stays behind. Explain what evidence from the surrounding text would settle the question.",
        ],
      },
    ],
  },
];

const SUBJECT_GUIDES: Guide[] = [
  {
    slug: "assamese-language-history",
    title: "How to support a claim about changes in Assamese",
    department: "Assamese",
    excerpt: "Compare two short passages and decide what their vocabulary, spelling and sentence structure can tell you about a change in language.",
    sections: [
      {
        heading: "Start with two comparable passages",
        paragraphs: [
          "Choose a short passage from a prescribed older text and another from a modern text in the same genre. Note the work, the approximate period and the edition. An editor may have modernised the spelling of the older work. Check the introduction before using that spelling as historical evidence.",
          "Copy just enough of each sentence to show the form you want to discuss. Underline the relevant ending or word. Write its meaning in context beside it. Similar spelling alone is a poor reason to assume that two words have the same function.",
        ],
      },
      {
        heading: "Test the explanation",
        paragraphs: [
          "Imagine that dialogue in one passage uses তুমি and another uses আপুনি. It would be risky to conclude that one form replaced the other over time. The relationship between the speakers could explain the difference. Compare two exchanges with similar levels of formality before proposing a historical change.",
          "In a short answer, name the feature, give evidence from each passage and explain one alternative interpretation. For a longer answer, add another independent example from the same period and explain whether it supports your first claim.",
        ],
      },
      {
        heading: "Practise a six-sentence answer",
        paragraphs: [
          "Write one opening claim in Assamese, two sentences giving evidence, one explaining the contrast, one checking the effect of genre or register and a final sentence stating how far the evidence takes you. Remove any date or quotation you cannot verify in the prescribed text.",
        ],
      },
    ],
  },
  {
    slug: "botany-life-cycle-diagrams",
    title: "Drawing a plant life cycle from memory",
    department: "Botany",
    excerpt: "Use the moss life cycle to check the direction of each arrow, the chromosome number and the difference between a spore and a gamete.",
    sections: [
      {
        heading: "Put the two changes in chromosome number on paper first",
        paragraphs: [
          "Draw a circle with fertilisation on the left and meiosis on the right. Above the circle put the diploid stages and below it put the haploid stages. Fertilisation joins two haploid gametes to form a diploid zygote. Meiosis in the spore capsule produces haploid spores from diploid spore mother cells.",
          "Complete the diploid arc from zygote to developing sporophyte to mature sporophyte with capsule. Label the foot, seta and capsule if the question asks for sporophyte structure. The sporophyte remains attached to the gametophyte in mosses.",
        ],
      },
      {
        heading: "Follow one spore",
        paragraphs: [
          "A moss spore germinates into a protonema. Buds on the protonema develop into leafy gametophytes. The gametophyte produces gametes by mitosis. In the presence of water a sperm can reach an egg and fertilisation closes the cycle.",
          "Check the diagram by covering the labels. A spore can start a gametophyte without fusion. An egg must fuse with a sperm to form the zygote in this sexual cycle. If both arrows go straight to a zygote, correct the spore arrow.",
        ],
      },
      {
        heading: "Adapt the drawing to a comparison question",
        paragraphs: [
          "Draw a second circle for a typical fern. Keep the two changes in chromosome number in place. Mark which generation forms the large familiar plant in each example. That single contrast gives your answer a clear starting point before you add differences in structure.",
        ],
      },
    ],
  },
  {
    slug: "commerce-business-statistics",
    title: "Choosing a mean in Business Statistics",
    department: "Commerce",
    excerpt: "Work through a shop’s sales ledger to see when a simple mean gives the wrong selling price and how to check a weighted mean.",
    sections: [
      {
        heading: "Identify what one observation represents",
        paragraphs: [
          "A shop sells 12 exercise books at ₹30 each in the morning and 8 at ₹45 each in the afternoon. What was the average price per book? Write down the quantity being averaged before choosing a formula. Each book should count once. Giving each time period one vote would give the two batches equal weight.",
          "The first batch earns 12 × ₹30 = ₹360. The second earns 8 × ₹45 = ₹360. Divide total sales of ₹720 by 20 books. The weighted mean is ₹36 per book.",
        ],
      },
      {
        heading: "Check the answer against the ledger",
        paragraphs: [
          "The simple mean of the two quoted prices is ₹37.50. At that average, 20 books would generate ₹750, which is ₹30 more than the recorded revenue. A second check is direction. More books sold at the lower price, so the weighted mean must fall below the midpoint of the two prices.",
          "For a frequency table, use a column for quantity, another for price and a third for their product. Add the quantities and products separately before dividing. Write the final unit as rupees per book.",
        ],
      },
      {
        heading: "Try a return",
        paragraphs: [
          "Suppose a customer returns two books from the ₹45 batch for a full refund. Work out the new average before reading further. Both revenue and quantity must change.",
          "The shop keeps ₹720 − ₹90 = ₹630 for 18 books, so the revised average is ₹35. If your result rose, check which batch you removed.",
        ],
      },
    ],
  },
  {
    slug: "philosophy-testing-arguments",
    title: "How to test an argument with a counterexample",
    department: "Philosophy",
    excerpt: "Separate the truth of a claim from the validity of an inference, then practise writing a short objection and a repair.",
    sections: [
      {
        heading: "Write the argument in three lines",
        paragraphs: [
          "Suppose a student says that if the library is closed, the entrance is locked. The entrance is locked, so the library must be closed. Write the conditional statement first, the observation second and the conclusion last. Use C for a closed library and L for a locked entrance. The form is C implies L, L, therefore C.",
          "The first premise says what follows when the library is closed. It leaves open the possibility of a locked entrance during opening hours. A conclusion may happen to be true even when the inference is invalid.",
        ],
      },
      {
        heading: "Build a possible case",
        paragraphs: [
          "Imagine the main entrance is locked for repairs while students enter through a side door. The library is open. It remains true that the main entrance is locked whenever the library is closed, and it is locked now. Both premises can hold while the conclusion fails. This is the fallacy of affirming the consequent.",
          "Make the meaning of entrance consistent throughout. If the first premise refers to one particular door and the observation refers to a different door, the example has changed the argument.",
        ],
      },
      {
        heading: "Repair the inference",
        paragraphs: [
          "Keep the original conditional but replace the observation with an unlocked main entrance. Now the library cannot be closed if the conditional is true. This is modus tollens. Finish by asking whether the conditional is reliable in the real library. That is a separate question about the premise.",
        ],
      },
    ],
  },
  {
    slug: "zoology-animal-diversity",
    title: "Comparing animal groups using observable features",
    department: "Zoology",
    excerpt: "Build a comparison of an earthworm and a roundworm, then use body organisation to explain how each moves.",
    sections: [
      {
        heading: "Compare one character at a time",
        paragraphs: [
          "Draw two columns labelled earthworm and Ascaris. For each row, use the same character on both sides. An earthworm has a segmented body with a true coelom. Ascaris is unsegmented and has a pseudocoelom. In a true coelom, mesoderm lines the cavity on both sides. A pseudocoelom lacks a complete mesodermal lining.",
          "Both animals have bilateral symmetry and a complete digestive tract. Including these similarities helps explain why either feature on its own would fail to distinguish the two specimens.",
        ],
      },
      {
        heading: "Connect structure to movement",
        paragraphs: [
          "In a typical earthworm, contraction of circular muscles makes a segment longer and thinner. Contraction of longitudinal muscles shortens and thickens it. Bristles help anchor parts of the body while waves of contraction move along it.",
          "Ascaris has longitudinal body wall muscles and lacks a corresponding circular muscle layer. Alternating contractions on opposite sides bend the body against the pressure of the cavity fluid. This explains its characteristic thrashing movement.",
        ],
      },
      {
        heading: "Check what the question actually shows",
        paragraphs: [
          "A photograph may show segmentation clearly, while the lining of the body cavity requires a suitable section. In a specimen question, identify the visible character first and label anatomical information you know from the textbook separately. Practise drawing both cross-sections side by side with the body wall and cavity labelled.",
        ],
      },
    ],
  },
  {
    slug: "ecology-species-richness",
    title: "Reading a biodiversity table without losing the units",
    department: "Ecology and Environmental Science",
    excerpt: "Compare two equally sampled plots using richness, relative abundance and evenness. Learn what a small sample can support.",
    sections: [
      {
        heading: "Count species and individuals separately",
        paragraphs: [
          "Imagine two plots of equal area surveyed with the same effort. Plot A has 10, 10 and 10 individuals of three plant species. Plot B has 28, 1 and 1 of the same species. Each plot has 30 individuals and a recorded richness of three species.",
          "Evenness differs. In Plot A each species represents one third of the sample. In Plot B the commonest species represents 28 ÷ 30, about 93.3%. The two rare species together represent about 6.7%.",
        ],
      },
      {
        heading: "Explain the limits of the evidence",
        paragraphs: [
          "If asked which plot has greater richness, the correct answer is a tie. If asked which has greater evenness, choose Plot A and support it with the proportions. For a named diversity index, use the definition given in your syllabus and state which direction means greater diversity.",
          "A single observation cannot establish why a species dominates. Before attributing the pattern to disturbance, ask about seasonal differences, shade and how the plots were selected.",
        ],
      },
      {
        heading: "Change one number",
        paragraphs: [
          "Add one individual of a fourth species to Plot B. Richness rises to four. The dominant species still accounts for 28 of 31 individuals, about 90.3%. This example shows why a change in richness does not tell you how evenly individuals are distributed.",
        ],
      },
    ],
  },
  {
    slug: "value-added-courses-paper-code-and-practice",
    title: "How to Choose the Right VAC Paper and Practise a Short Answer",
    department: "Value Added Courses",
    excerpt: "Check the course code before using a past paper. Then practise turning a general statement into an answer with a specific example.",
    sections: [
      {
        heading: "Match the whole code",
        paragraphs: [
          "UNIVAC101T and NSSVAC101T both end in VAC101T. The first is Understanding India and the second is National Service Scheme. A search for the shared ending can bring up both. Copy the full code from your course registration, check the title on the first page of the paper, and compare the units with your current syllabus.",
          "Keep a list of questions under each unit heading. Put a question aside if you cannot identify its topic in your syllabus. A question from another VAC option can look familiar and still take up revision time you need for your own course.",
        ],
      },
      {
        heading: "Practise with a campus example",
        paragraphs: [
          "Try this sample prompt for community service practice. How could volunteers tell whether a campus book collection helped students get the books they needed?",
          "A first draft might say that the volunteers collected 100 books. That measures donations. To answer the question, record the titles students request before the collection and count how many requests are filled. If 30 students each request one book and 18 receive it, the collection meets 18 out of 30 requests, or 60%.",
          "Finish by naming one limit. The count tells you who received a requested book, but it cannot tell you whether their grades improved. Now close the guide and write your answer in three sentences covering the measure, the calculation and the limit.",
        ],
      },
    ],
  },
];

export const ALL_GUIDES: Guide[] = [...GUIDES, ...MORE_GUIDES, ...SUBJECT_GUIDES];

export function guideForDepartment(name: string) {
  const key = name.trim().toLowerCase();
  return ALL_GUIDES.find(guide => guide.department.toLowerCase() === key);
}
