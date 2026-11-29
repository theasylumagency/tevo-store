import assert from "node:assert/strict";
import test from "node:test";
import { contactPresentation } from "../src/lib/contact-presentation";
test("public contact channels require actual usable data",()=>{
  assert.deepEqual(contactPresentation({phone:null,email:null,hours:null}),{phone:null,email:null,hours:null});
  const invalid=contactPresentation({phone:"[შესავსებია: contact.phone]",email:"invalid",hours:" "});
  assert.equal(invalid.phone,null);assert.equal(invalid.email,null);assert.equal(invalid.hours,null);
  const c=contactPresentation({phone:"599 00 00 00",email:"hello@example.com",hours:"10:00–18:00"});
  assert.equal(c.phone?.href,"tel:+995599000000");
  assert.equal(c.email?.href,"mailto:hello@example.com");
  assert.equal(c.hours,"10:00–18:00");
});
