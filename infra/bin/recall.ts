import { App } from 'aws-cdk-lib';
import { RecallStack } from '../lib/recall-stack.js';

const app = new App();

/** Settings come from `cdk deploy -c key=value` (or cdk.context.json). */
const ctx = (key: string): string | undefined => {
  const value: unknown = app.node.tryGetContext(key);
  return typeof value === 'string' && value.length > 0 ? value : undefined;
};

const account = process.env.CDK_DEFAULT_ACCOUNT;
const region = ctx('region') ?? process.env.CDK_DEFAULT_REGION ?? 'us-east-1';

new RecallStack(app, 'Recall', {
  // The CloudFront prefix-list lookup needs a concrete account and region.
  env: { account, region },
  githubSubPrefix: ctx('githubSubPrefix'),
  githubOidcProviderArn: ctx('githubOidcProviderArn'),
  budgetEmail: ctx('budgetEmail'),
  instanceType: ctx('instanceType'),
  description: 'Recall collaborative whiteboard (CloudFront + S3 + EC2)',
});
