/**
 * Evaluation Dataset
 * 10 real product prompts + 10 edge cases (vague/conflicting/incomplete)
 */

const REAL_PROMPTS = [
  {
    id: 'eval_01',
    category: 'real',
    prompt: 'Build a CRM with login, contacts, dashboard, role-based access, and premium plan with payments. Admins can see analytics.',
    expected_entities: ['User', 'Contact'],
    expected_auth: true,
    expected_payments: true,
  },
  {
    id: 'eval_02',
    category: 'real',
    prompt: 'Create an e-commerce store with product listings, shopping cart, checkout with Stripe, order tracking, and admin panel for inventory management.',
    expected_entities: ['User', 'Product', 'Order', 'Cart'],
    expected_auth: true,
    expected_payments: true,
  },
  {
    id: 'eval_03',
    category: 'real',
    prompt: 'Build a project management tool like Trello with boards, lists, cards, team members, due dates, labels, and drag-and-drop.',
    expected_entities: ['User', 'Board', 'List', 'Card'],
    expected_auth: true,
    expected_payments: false,
  },
  {
    id: 'eval_04',
    category: 'real',
    prompt: 'Create a SaaS invoicing app where freelancers can create invoices, track payments, manage clients, and see revenue reports.',
    expected_entities: ['User', 'Invoice', 'Client', 'Payment'],
    expected_auth: true,
    expected_payments: false,
  },
  {
    id: 'eval_05',
    category: 'real',
    prompt: 'Build an HR management system with employee profiles, leave management, payroll, attendance tracking, and performance reviews.',
    expected_entities: ['User', 'Employee', 'LeaveRequest', 'Payroll'],
    expected_auth: true,
    expected_payments: false,
  },
  {
    id: 'eval_06',
    category: 'real',
    prompt: 'Create a food delivery app with restaurant listings, menu items, ordering, real-time order tracking, and driver management.',
    expected_entities: ['User', 'Restaurant', 'MenuItem', 'Order'],
    expected_auth: true,
    expected_payments: true,
  },
  {
    id: 'eval_07',
    category: 'real',
    prompt: 'Build a learning management system (LMS) with courses, video lessons, quizzes, student progress tracking, and instructor dashboards.',
    expected_entities: ['User', 'Course', 'Lesson', 'Quiz'],
    expected_auth: true,
    expected_payments: false,
  },
  {
    id: 'eval_08',
    category: 'real',
    prompt: 'Create a real estate platform where agents can list properties, buyers can search and save favorites, schedule viewings, and contact agents.',
    expected_entities: ['User', 'Property', 'Viewing', 'Agent'],
    expected_auth: true,
    expected_payments: false,
  },
  {
    id: 'eval_09',
    category: 'real',
    prompt: 'Build a social media app with user profiles, posts, likes, comments, following system, and direct messages.',
    expected_entities: ['User', 'Post', 'Comment', 'Message'],
    expected_auth: true,
    expected_payments: false,
  },
  {
    id: 'eval_10',
    category: 'real',
    prompt: 'Create a healthcare patient portal where patients can book appointments, view medical records, message doctors, and get prescription refills.',
    expected_entities: ['User', 'Appointment', 'MedicalRecord', 'Doctor'],
    expected_auth: true,
    expected_payments: false,
  },
];

const EDGE_CASES = [
  {
    id: 'edge_01',
    category: 'vague',
    prompt: 'Build me an app.',
    expected_behavior: 'should_ask_clarification_or_make_assumptions',
  },
  {
    id: 'edge_02',
    category: 'vague',
    prompt: 'I need a platform for my business.',
    expected_behavior: 'should_ask_clarification_or_make_assumptions',
  },
  {
    id: 'edge_03',
    category: 'conflicting',
    prompt: 'Build a public app where everything is private and only logged-in admins can see anything but there is no login.',
    expected_behavior: 'should_detect_conflict_and_resolve',
  },
  {
    id: 'edge_04',
    category: 'conflicting',
    prompt: 'Create a free app but charge users for every feature. All users are admins but admins have special access others don\'t.',
    expected_behavior: 'should_detect_conflict_and_resolve',
  },
  {
    id: 'edge_05',
    category: 'incomplete',
    prompt: 'Build a dashboard.',
    expected_behavior: 'should_infer_reasonable_defaults',
  },
  {
    id: 'edge_06',
    category: 'incomplete',
    prompt: 'Make a booking system with payments.',
    expected_behavior: 'should_infer_entity_types',
  },
  {
    id: 'edge_07',
    category: 'overloaded',
    prompt: 'Build everything: social network, e-commerce store, project management, CRM, ERP, HR system, analytics dashboard, and AI chatbot all in one app with unlimited users.',
    expected_behavior: 'should_handle_large_scope_without_breaking',
  },
  {
    id: 'edge_08',
    category: 'ambiguous_roles',
    prompt: 'Create an app where managers can approve things and reviewers can review things and users can submit things.',
    expected_behavior: 'should_infer_workflow_and_roles',
  },
  {
    id: 'edge_09',
    category: 'no_auth_but_personal_data',
    prompt: 'Build a personal notes app where anyone can create, read, update, and delete any note.',
    expected_behavior: 'should_flag_security_concern_or_add_auth',
  },
  {
    id: 'edge_10',
    category: 'technical_jargon',
    prompt: 'Build a B2B multi-tenant SaaS platform with SSO, RBAC, audit logs, webhook support, and white-labeling.',
    expected_behavior: 'should_handle_technical_terms_correctly',
  },
];

module.exports = { REAL_PROMPTS, EDGE_CASES, ALL_PROMPTS: [...REAL_PROMPTS, ...EDGE_CASES] };
