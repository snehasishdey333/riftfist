// Athlete selections for the drill menu. The sequences and difficulty are original game settings.
export const divisions = {
  Flyweight: ['Joshua Van', 'Manel Kape', 'Alexandre Pantoja'],
  Bantamweight: ['Petr Yan', "Sean O’Malley", 'Merab Dvalishvili'],
  Featherweight: ['Alexander Volkanovski', 'Diego Lopes', 'Movsar Evloev'],
  Lightweight: ['Ilia Topuria', 'Justin Gaethje', 'Arman Tsarukyan'],
  Welterweight: ['Michael Morales', 'Ian Machado Garry', 'Islam Makhachev'],
  Middleweight: ['Sean Strickland', 'Dricus Du Plessis', 'Khamzat Chimaev'],
  'Light heavyweight': ['Jiří Procházka', 'Alex Pereira', 'Magomed Ankalaev'],
  Heavyweight: ['Tom Aspinall', 'Ciryl Gane', 'Curtis Blaydes'],
  "Women’s strawweight": ['Zhang Weili', 'Tatiana Suarez', 'Mackenzie Dern'],
  "Women’s flyweight": ['Alexa Grasso', 'Natalia Silva', 'Valentina Shevchenko'],
  "Women’s bantamweight": ['Amanda Nunes', 'Julianna Peña', 'Kayla Harrison'],
};

export const routines = [
  { name: 'Boxing', sequence: ['punch', 'punch', 'kick'], combo: ['punch', 'punch', 'guard'], tempo: 0.88 },
  { name: 'Kickboxing', sequence: ['kick', 'punch', 'kick'], combo: ['punch', 'kick', 'guard'], tempo: 1 },
  { name: 'Inside work', sequence: ['punch', 'kick', 'punch'], combo: ['grab', 'elbow', 'punch'], tempo: 1.10 },
];

export const tips = {
  punch: 'Extend one arm, then return to guard',
  kick: 'Lift one knee, extend and bring it back',
  elbow: 'Keep your arm folded and sweep inward',
  grab: 'Reach with both hands and draw them together',
  guard: 'Bring both hands up by your cheeks',
};
