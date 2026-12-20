/**
 * Schools and Departments of Assam University (Silchar Campus):
 * 16 schools, 41 departments.
 * Source: official AUS Schools and Departments page
 * (aus.ac.in/assamese-department/schools-departments), checked
 * 20 Dec 2026. Obvious source typos corrected (Visual Arts,
 * Applied Science and Humanities, Jawaharlal).
 *
 * `fyug: true` = the subject is already covered as a college FYUG
 * department on ExamArchive (25 of the 41). `syllabusSlug` is set
 * only where a real /syllabus/<slug> page exists in
 * syllabus-departments.ts; FYUG subjects without a syllabus page
 * yet get the badge but no link. The other 16 departments are
 * campus-only (professional UG / PG / IDC) and marked
 * "Covering soon" — they are covered after the college FYUG
 * departments.
 * Static data: this page costs zero database reads.
 */
export interface CampusDepartment {
  name: string;
  /** e.g. "Diphu Campus" for the two departments not at Silchar. */
  campusNote?: string;
  /** True when the subject is already covered in college FYUG. */
  fyug: boolean;
  /** Slug under /syllabus/, only when that page really exists. */
  syllabusSlug?: string;
  /** Official external resources (ECE syllabus PDFs for now). */
  resources?: { label: string; href: string }[];
  /** Small print shown under the department name. */
  note?: string;
}

export interface CampusSchool {
  name: string;
  departments: CampusDepartment[];
}

export const SCHOOLS_AND_DEPARTMENTS: CampusSchool[] = [
  {
    name: "Rabindranath Tagore School of Languages and Cultural Studies",
    departments: [
      { name: "Linguistics", fyug: false },
      { name: "Bengali", fyug: true, syllabusSlug: "bengali" },
      { name: "Hindi", fyug: true },
      { name: "Manipuri", fyug: true },
      { name: "Sanskrit", fyug: true },
      { name: "Indian Comparative Literature", fyug: false },
      { name: "Urdu", fyug: true },
      { name: "Assamese", campusNote: "Diphu Campus", fyug: true, syllabusSlug: "assamese" },
    ],
  },
  {
    name: "Suniti Kumar Chattopadhyay School of English and Foreign Languages Studies",
    departments: [
      { name: "English", fyug: true, syllabusSlug: "english" },
      { name: "Arabic", fyug: true },
      { name: "French", fyug: false },
    ],
  },
  {
    name: "Mahatma Gandhi School of Economics and Commerce",
    departments: [
      { name: "Economics", fyug: true, syllabusSlug: "economics" },
      { name: "Commerce", fyug: true, syllabusSlug: "commerce" },
    ],
  },
  {
    name: "Jadunath Sarkar School of Social Sciences",
    departments: [
      { name: "Political Science", fyug: true, syllabusSlug: "political-science" },
      { name: "History", fyug: true, syllabusSlug: "history" },
      { name: "Sociology", fyug: true },
      { name: "Social Work", fyug: false },
      { name: "Anthropology", campusNote: "Diphu Campus", fyug: true },
    ],
  },
  {
    name: "Abanindranath Tagore School of Creative Arts and Communication Studies",
    departments: [
      { name: "Mass Communication", fyug: true },
      { name: "Visual Arts", fyug: false },
      { name: "Performing Arts", fyug: false },
    ],
  },
  {
    name: "Sarvepalli Radhakrishnan School of Philosophy",
    departments: [{ name: "Philosophy", fyug: true, syllabusSlug: "philosophy" }],
  },
  {
    name: "Ashutosh Mukhopadhyay School of Education",
    departments: [
      // FYUG subject name is "Education"; no /syllabus/education page yet.
      { name: "Educational Science", fyug: true },
    ],
  },
  {
    name: "Albert Einstein School of Physical Sciences",
    departments: [
      { name: "Physics", fyug: true, syllabusSlug: "physics" },
      { name: "Chemistry", fyug: true, syllabusSlug: "chemistry" },
      { name: "Mathematics", fyug: true, syllabusSlug: "mathematics" },
      { name: "Computer Science", fyug: true },
      { name: "Statistics", fyug: true },
    ],
  },
  {
    name: "Hargobind Khurana School of Life Sciences",
    departments: [
      { name: "Life Science and Bioinformatics", fyug: false },
      { name: "Microbiology", fyug: false },
      { name: "Biotechnology", fyug: true },
    ],
  },
  {
    name: "Jawaharlal Nehru School of Management Studies",
    departments: [{ name: "Business Administration", fyug: true }],
  },
  {
    name: "E. P. Odum School of Environmental Sciences",
    departments: [
      { name: "Ecology and Environmental Science", fyug: true, syllabusSlug: "ees" },
    ],
  },
  {
    name: "Triguna Sen School of Technology",
    departments: [
      { name: "Agricultural Engineering", fyug: false },
      { name: "Computer Science and Engineering", fyug: false },
      {
        name: "Electronics and Communication Engineering",
        fyug: false,
        note: "B.Tech ECE. The 2015-16 PDF is the latest full ECE syllabus Assam University has published online; the first-year syllabus was updated in 2023.",
        resources: [
          {
            label: "B.Tech ECE syllabus 2015-16 (official PDF)",
            href: "http://www.aus.ac.in/tssot-ece/academics/htdocs/wp-content/uploads/file-manager/Syllabus-ECE-2015-Details-v5.pdf",
          },
          {
            label: "B.Tech first-year syllabus 2023 (official PDF)",
            href: "http://www.aus.ac.in/applied-science-humanities/wp-content/uploads/sites/111/2023/08/2023-TSSOT-ASH-Course-structure-and-syllabus-for-1st-year.pdf",
          },
        ],
      },
      { name: "Applied Science and Humanities", fyug: false },
    ],
  },
  {
    name: "Susruta School of Medical and Paramedical Sciences",
    departments: [{ name: "Pharmaceutical Sciences", fyug: false }],
  },
  {
    name: "Aryabhatta School of Earth Sciences",
    departments: [{ name: "Earth Sciences", fyug: false }],
  },
  {
    name: "Swami Vivekananda School of Library Sciences",
    departments: [{ name: "Library and Information Science", fyug: false }],
  },
  {
    name: "Deshabandhu Chittaranjan School of Legal Studies",
    departments: [{ name: "Law", fyug: false }],
  },
];

export const CAMPUS_DEPARTMENT_COUNT = SCHOOLS_AND_DEPARTMENTS.reduce(
  (total, school) => total + school.departments.length,
  0,
);

export const CAMPUS_FYUG_COUNT = SCHOOLS_AND_DEPARTMENTS.reduce(
  (total, school) =>
    total + school.departments.filter((dept) => dept.fyug).length,
  0,
);
