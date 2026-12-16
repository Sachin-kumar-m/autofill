'use strict';
const fs = require('node:fs');
const path = require('node:path');

const read = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config', `${name}.json`), 'utf8'));

/** Sample profile used across tests (the real config/profile.json ships empty). */
const sampleProfile = {
  firstName: 'Asha',
  lastName: 'Rao',
  fullName: 'Asha Rao',
  email: 'asha@example.com',
  phone: '+91 98765 43210',
  city: 'Bengaluru',
  country: 'India',
  linkedin: 'https://linkedin.com/in/asha',
  website: 'https://asha.dev',
  currentCompany: 'Acme Corp',
  noticePeriod: '30 days',
  workAuthorization: 'Yes',
  requiresSponsorship: 'No',
  customAnswers: { 'why do you want to work here': 'Because the mission fits my skills.' }
};

function makeConfig(profileOverrides = {}) {
  return {
    profile: { ...sampleProfile, ...profileOverrides },
    mappings: read('field-mappings'),
    settings: read('settings'),
    messages: read('messages'),
    learnedMappings: []
  };
}

/** Builds a scanner-style descriptor for matcher tests (no DOM needed). */
function desc(overrides = {}) {
  return {
    kind: 'text',
    type: 'text',
    name: '',
    id: '',
    autocomplete: '',
    label: '',
    ariaLabel: '',
    placeholder: '',
    nearbyText: '',
    required: false,
    options: [],
    element: null,
    ...overrides
  };
}

function contextFor(config, extra = {}) {
  const matcher = require('../src/content/matcher.js');
  return {
    candidates: matcher.buildCandidates(config),
    profile: config.profile,
    mappings: config.mappings,
    settings: config.settings,
    learnedMappings: config.learnedMappings,
    hostname: 'jobs.example.com',
    ...extra
  };
}

module.exports = { read, sampleProfile, makeConfig, desc, contextFor };
