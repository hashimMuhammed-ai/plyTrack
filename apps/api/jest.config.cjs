module.exports = {
  displayName: 'api',
  preset: '../../jest.preset.js',
  testEnvironment: 'node',
  transform: {
    '^.+\\.[tj]s$': ['ts-jest', { tsconfig: '<rootDir>/tsconfig.spec.json' }],
  },
  moduleFileExtensions: ['ts', 'js', 'html'],
  moduleNameMapper: {
    '^pdfkit$': '<rootDir>/../../node_modules/pdfkit/js/pdfkit.standalone.js',
  },
  coverageDirectory: '../../coverage/apps/api',
};
