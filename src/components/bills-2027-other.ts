/*
  The other prefiled 2027 bills that touch school money. Each one was read on
  lawfilesext.leg.wa.gov on 2026-12-22 or 2026-12-23. They are listed without a
  dollar figure because the bill sets no amount, or because the answer depends
  on something no statewide file records by district (what a district buys, how
  its voters would vote, which families would leave).
*/
export type OtherBill = {
  /** Bill numbers, comma-separated: a House bill and its Senate twin, or a
      resolution and the law that carries it out. */
  numbers: string;
  title: string;
  summary: string;
};

export const OTHER_BILLS: { heading: string; bills: OtherBill[] }[] = [
  {
    heading: 'Bonds, buildings and property tax',
    bills: [
      {
        numbers: 'HJR 4201, HB 1034',
        title: 'School bonds by simple majority',
        summary:
          'Today a school bond needs 60% of the vote to pass. It would need just over 50%. This changes the state constitution, so voters statewide would decide.',
      },
      {
        numbers: 'HB 1023, SB 5016',
        title: 'Schools on military bases',
        summary:
          'The state’s share of the cost of building schools on military bases would go up by 15 percent. Those buildings would no longer count as space a district already has.',
      },
      {
        numbers: 'SB 5067',
        title: 'No property tax from age 75',
        summary:
          'From 2028, homeowners 75 and older would pay no property tax on their home. Other property owners would likely pay more to make up for it.',
      },
      {
        numbers: 'HJR 4200',
        title: 'Home values held at purchase price',
        summary:
          'A home would be taxed on the price its owner paid, not on what it is worth today. That could lower how much some districts can collect. Voters statewide would decide.',
      },
      {
        numbers: 'HJR 4204',
        title: 'Homestead exemption',
        summary:
          'Lawmakers could make up to $250,000 of a home’s value free of the state property tax, which pays for schools. Local school levies would not change. Voters statewide would decide.',
      },
    ],
  },
  {
    heading: 'What districts pay for',
    bills: [
      {
        numbers: 'HB 1021',
        title: 'No sales tax for schools',
        summary:
          'From January 1, 2028, schools and districts would pay no sales tax. How much a district saves depends on what it buys.',
      },
      {
        numbers: 'HB 1017',
        title: 'No fuel tax for school buses',
        summary: 'From July 1, 2027, districts would pay no state fuel tax on fuel for school buses.',
      },
      {
        numbers: 'SB 5038',
        title: 'Limits on strict liability',
        summary:
          'Today, under the state discrimination law, a district is automatically responsible for sexual misconduct by an employee. The person harmed would have to show the district was at fault. This could change what liability insurance costs.',
      },
      {
        numbers: 'SB 5141',
        title: 'Public records requests',
        summary:
          'Districts could charge for the staff time that very large records requests take. This would not apply to parents, employees or news media.',
      },
      {
        numbers: 'SB 5015',
        title: 'School board pay',
        summary:
          'From 2030-31, boards that finish finance training could pay members up to $13,750 a year instead of $4,800. The state would pay 75% of the increase.',
      },
    ],
  },
  {
    heading: 'Money that follows students',
    bills: [
      {
        numbers: 'HB 1019',
        title: 'Running Start',
        summary:
          'Running Start students take college classes during high school. Today districts keep 7% of the state money for them. When a college charges less than the state pays, the district would keep the difference.',
      },
      {
        numbers: 'SB 5127',
        title: 'Online schools',
        summary:
          'The state would pay $7,995 a year for each student in an online school run by a for-profit company. Students in in-person alternative programs would bring their district’s regular amount.',
      },
      {
        numbers: 'HB 1121, HB 1120',
        title: 'Private school scholarships',
        summary:
          'HB 1121 would give families state money for private school and other costs. HB 1120 would join a federal tax credit for people who donate to scholarships. A district loses state money for each student who leaves.',
      },
    ],
  },
  {
    heading: 'State budget rules',
    bills: [
      {
        numbers: 'HB 1084, HB 1085',
        title: 'Spending limit and priorities',
        summary:
          'HB 1084 would limit state spending from July 2029. HB 1085 would make lawmakers pass the budget in a set order: debt payments first, then K-12 schools.',
      },
    ],
  },
];
