import { resources } from "./resources";
export const pages = new Map<string,string[]>([
  ["/", ["GST Billing & Accounting Software in India", "Create GST invoices, manage inventory and track payments with Aassay Biz. Compare plans or book a demo for your business in India."]],
  ["/pricing", ["Plans & Pricing for GST Billing Software", "Compare Aassay Biz plans and features for invoicing, accounting and inventory management. Choose a plan for your business."]],
  ["/contact", ["Contact Aassay Biz", "Get in touch with Aassay Biz for product questions, billing help or support with your account."]],
  ["/book-demo", ["Book an Aassay Biz Demo", "See how Aassay Biz handles GST invoicing, stock and payment tracking. Book a demo to explore the features your team needs."]],
  ["/partner", ["Partner with Aassay Biz", "Explore the Aassay Biz partner program and apply to help businesses manage GST billing, accounting and inventory."]],
  ["/privacy-policy", ["Privacy Policy", "Learn how Aassay Biz collects, uses and protects your personal information."]],
  ["/terms-of-service", ["Terms & Conditions", "Read the terms for using Aassay Biz, including account access, subscription billing and user responsibilities."]],
  ["/refund-policy", ["Cancellation & Refund Policy", "Review Aassay Biz subscription cancellation, renewal and refund conditions before choosing a plan."]],
  ...resources.map(([path,title,description]):[string,string[]]=>[path,[title,description]]),
]);
