import {
  CfnOutput,
  Duration,
  Fn,
  RemovalPolicy,
  Stack,
  type StackProps,
  aws_budgets as budgets,
  aws_cloudfront as cloudfront,
  aws_cloudfront_origins as origins,
  aws_ec2 as ec2,
  aws_ecr as ecr,
  aws_iam as iam,
  aws_s3 as s3,
} from 'aws-cdk-lib';
import type { Construct } from 'constructs';

export interface RecallStackProps extends StackProps {
  /**
   * The repository allowed to deploy, exactly as GitHub writes it in its OIDC tokens: the `sub_claim_prefix` from
   * https://api.github.com/repos/OWNER/REPO/actions/oidc/customization/sub. Newer repositories include numeric IDs
   * ("repo:owner@123/repo@456"), so it can't be built from the name alone. Omit to skip the deploy role.
   */
  githubSubPrefix?: string;
  /** ARN of an existing GitHub OIDC provider in the account (there can only be one). */
  githubOidcProviderArn?: string;
  /** Email for the $1/month cost alert. Omit to skip the budget. */
  budgetEmail?: string;
  /** Defaults to t3.micro (free-tier eligible in most regions). */
  instanceType?: string;
}

/**
 * Recall on AWS:
 *   CloudFront ─┬─ /*            → S3 (built web app)
 *               ├─ /files/*      → S3 (uploaded PDFs / images)
 *               └─ /api/*, /socket.io/* → EC2 (Docker container, port 80)
 */
export class RecallStack extends Stack {
  constructor(scope: Construct, id: string, props: RecallStackProps = {}) {
    super(scope, id, props);

    // ---------- Storage ----------
    const webBucket = new s3.Bucket(this, 'WebBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      removalPolicy: RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    const uploadsBucket = new s3.Bucket(this, 'UploadsBucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      removalPolicy: RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
      // Browsers PUT directly to S3 with presigned URLs (the signature is the access control).
      cors: [
        {
          allowedMethods: [s3.HttpMethods.PUT],
          allowedOrigins: ['*'],
          allowedHeaders: ['*'],
          maxAge: 3000,
        },
      ],
      // Rooms live in memory, so old uploads are never referenced again; keeps storage in the free tier.
      lifecycleRules: [{ prefix: 'files/', expiration: Duration.days(30) }],
    });

    const repository = new ecr.Repository(this, 'ServerRepository', {
      repositoryName: 'recall-server',
      imageScanOnPush: true,
      lifecycleRules: [{ description: 'Keep the last 5 images', maxImageCount: 5 }],
      removalPolicy: RemovalPolicy.DESTROY,
      emptyOnDelete: true,
    });

    // ---------- Network ----------
    // One AZ, public subnet only, no NAT gateway (NAT costs ~$32/month).
    const vpc = new ec2.Vpc(this, 'Vpc', {
      maxAzs: 1,
      natGateways: 0,
      subnetConfiguration: [{ name: 'public', subnetType: ec2.SubnetType.PUBLIC, cidrMask: 24 }],
    });

    const securityGroup = new ec2.SecurityGroup(this, 'ServerSg', {
      vpc,
      description: 'Recall server: HTTP from CloudFront only',
      allowAllOutbound: true,
    });
    const cloudFrontPrefixList = ec2.PrefixList.fromLookup(this, 'CloudFrontOriginFacing', {
      prefixListName: 'com.amazonaws.global.cloudfront.origin-facing',
    });
    securityGroup.addIngressRule(
      ec2.Peer.prefixList(cloudFrontPrefixList.prefixListId),
      ec2.Port.tcp(80),
      'CloudFront origin-facing servers',
    );

    // ---------- Server instance ----------
    const role = new iam.Role(this, 'ServerRole', {
      assumedBy: new iam.ServicePrincipal('ec2.amazonaws.com'),
      // Session Manager instead of SSH: no port 22, no key pairs.
      managedPolicies: [iam.ManagedPolicy.fromAwsManagedPolicyName('AmazonSSMManagedInstanceCore')],
    });
    repository.grantPull(role);
    uploadsBucket.grantPut(role, 'files/*');

    const userData = ec2.UserData.forLinux();
    userData.addCommands(
      'set -euxo pipefail',
      // 1 GB swap so the 1 GB instance survives memory spikes.
      'if [ ! -f /swapfile ]; then dd if=/dev/zero of=/swapfile bs=1M count=1024 && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile && echo "/swapfile swap swap defaults 0 0" >> /etc/fstab; fi',
      'dnf install -y docker',
      'systemctl enable --now docker',
      'mkdir -p /opt/recall',
      'cat > /opt/recall/recall.env <<EOF',
      'STORAGE=s3',
      `S3_BUCKET=${uploadsBucket.bucketName}`,
      `AWS_REGION=${this.region}`,
      'EOF',
      "cat > /opt/recall/deploy.sh <<'EOF'",
      '#!/bin/bash',
      '# Usage: deploy.sh [image-tag]   (run by GitHub Actions through SSM)',
      'set -euo pipefail',
      'TAG="${1:-latest}"',
      `REPO="${repository.repositoryUri}"`,
      'REGISTRY="${REPO%%/*}"',
      `aws ecr get-login-password --region ${this.region} | docker login --username AWS --password-stdin "$REGISTRY"`,
      'docker pull "$REPO:$TAG"',
      'docker rm -f recall-server 2>/dev/null || true',
      'docker run -d --name recall-server --restart always -p 80:8080 \\',
      '  --env-file /opt/recall/recall.env --memory 700m \\',
      '  --log-opt max-size=10m --log-opt max-file=3 \\',
      '  "$REPO:$TAG"',
      'docker image prune -af >/dev/null || true',
      'echo "Deployed $REPO:$TAG"',
      'EOF',
      'chmod +x /opt/recall/deploy.sh',
      // First boot: start the latest image if CI has pushed one already.
      '/opt/recall/deploy.sh latest || echo "No image yet - push to main to deploy"',
    );

    const launchTemplate = new ec2.LaunchTemplate(this, 'ServerTemplate', {
      instanceType: new ec2.InstanceType(props.instanceType ?? 't3.micro'),
      machineImage: ec2.MachineImage.latestAmazonLinux2023(),
      role,
      securityGroup,
      userData,
      requireImdsv2: true,
      // The container sits one network hop behind the host, so it needs hop limit 2 to reach instance credentials.
      httpPutResponseHopLimit: 2,
      blockDevices: [
        {
          deviceName: '/dev/xvda',
          volume: ec2.BlockDeviceVolume.ebs(20, { volumeType: ec2.EbsDeviceVolumeType.GP3, encrypted: true }),
        },
      ],
    });

    const instance = new ec2.CfnInstance(this, 'Server', {
      launchTemplate: {
        launchTemplateId: launchTemplate.launchTemplateId,
        version: launchTemplate.versionNumber,
      },
      subnetId: vpc.publicSubnets[0]!.subnetId,
      tags: [{ key: 'Name', value: 'recall-server' }],
    });

    // A fixed address, so the CloudFront origin never goes stale after a stop/start.
    const eip = new ec2.CfnEIP(this, 'ServerIp', { domain: 'vpc' });
    new ec2.CfnEIPAssociation(this, 'ServerIpAssociation', {
      allocationId: eip.attrAllocationId,
      instanceId: instance.ref,
    });

    // CloudFront needs a DNS name, not an IP. EC2 publishes one for every public IP.
    const dnsSuffix = this.region === 'us-east-1' ? 'compute-1.amazonaws.com' : `${this.region}.compute.amazonaws.com`;
    const serverDns = Fn.join('', ['ec2-', Fn.join('-', Fn.split('.', eip.attrPublicIp)), '.', dnsSuffix]);

    // ---------- CDN ----------
    const serverBehavior: cloudfront.BehaviorOptions = {
      origin: new origins.HttpOrigin(serverDns, {
        protocolPolicy: cloudfront.OriginProtocolPolicy.HTTP_ONLY,
        httpPort: 80,
      }),
      viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
      cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
      // Forwards query strings and the WebSocket upgrade headers socket.io needs.
      originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
    };

    const distribution = new cloudfront.Distribution(this, 'Cdn', {
      comment: 'Recall',
      defaultRootObject: 'index.html',
      priceClass: cloudfront.PriceClass.PRICE_CLASS_100,
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(webBucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        responseHeadersPolicy: cloudfront.ResponseHeadersPolicy.SECURITY_HEADERS,
        compress: true,
      },
      additionalBehaviors: {
        '/api/*': serverBehavior,
        '/socket.io/*': serverBehavior,
        '/files/*': {
          origin: origins.S3BucketOrigin.withOriginAccessControl(uploadsBucket),
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
          responseHeadersPolicy: cloudfront.ResponseHeadersPolicy.SECURITY_HEADERS,
        },
      },
    });

    // ---------- GitHub Actions deploy role (optional) ----------
    let deployRole: iam.Role | undefined;
    if (props.githubSubPrefix) {
      const provider = props.githubOidcProviderArn
        ? iam.OpenIdConnectProvider.fromOpenIdConnectProviderArn(this, 'GithubOidc', props.githubOidcProviderArn)
        : new iam.OpenIdConnectProvider(this, 'GithubOidc', {
            url: 'https://token.actions.githubusercontent.com',
            clientIds: ['sts.amazonaws.com'],
          });

      deployRole = new iam.Role(this, 'GithubDeployRole', {
        description: `Deploys Recall from ${props.githubSubPrefix} (production environment)`,
        maxSessionDuration: Duration.hours(1),
        assumedBy: new iam.WebIdentityPrincipal(provider.openIdConnectProviderArn, {
          // The deploy job sets `environment: production`, so GitHub's subject names the environment, not the branch.
          // Limit that environment to the main branch in the GitHub repository settings.
          StringEquals: {
            'token.actions.githubusercontent.com:aud': 'sts.amazonaws.com',
            'token.actions.githubusercontent.com:sub': `${props.githubSubPrefix}:environment:production`,
          },
        }),
      });
      repository.grantPullPush(deployRole);
      webBucket.grantReadWrite(deployRole);
      webBucket.grantDelete(deployRole);
      distribution.grantCreateInvalidation(deployRole);
      deployRole.addToPolicy(
        new iam.PolicyStatement({
          actions: ['ssm:SendCommand'],
          resources: [
            `arn:${this.partition}:ec2:${this.region}:${this.account}:instance/${instance.ref}`,
            `arn:${this.partition}:ssm:${this.region}::document/AWS-RunShellScript`,
          ],
        }),
      );
      deployRole.addToPolicy(
        new iam.PolicyStatement({
          actions: ['ssm:GetCommandInvocation', 'ssm:ListCommandInvocations'],
          resources: ['*'],
        }),
      );
    }

    // ---------- Cost alert (optional) ----------
    if (props.budgetEmail) {
      new budgets.CfnBudget(this, 'MonthlyBudget', {
        budget: {
          budgetName: 'recall-monthly',
          budgetType: 'COST',
          timeUnit: 'MONTHLY',
          budgetLimit: { amount: 1, unit: 'USD' },
        },
        notificationsWithSubscribers: [
          {
            notification: { notificationType: 'ACTUAL', comparisonOperator: 'GREATER_THAN', threshold: 80 },
            subscribers: [{ subscriptionType: 'EMAIL', address: props.budgetEmail }],
          },
          {
            notification: { notificationType: 'FORECASTED', comparisonOperator: 'GREATER_THAN', threshold: 100 },
            subscribers: [{ subscriptionType: 'EMAIL', address: props.budgetEmail }],
          },
        ],
      });
    }

    // ---------- Outputs (copy these into GitHub repository variables) ----------
    new CfnOutput(this, 'Url', { value: `https://${distribution.distributionDomainName}` });
    new CfnOutput(this, 'AwsRegion', { value: this.region });
    new CfnOutput(this, 'DistributionId', { value: distribution.distributionId });
    new CfnOutput(this, 'WebBucketName', { value: webBucket.bucketName });
    new CfnOutput(this, 'UploadsBucketName', { value: uploadsBucket.bucketName });
    new CfnOutput(this, 'EcrRepositoryUri', { value: repository.repositoryUri });
    new CfnOutput(this, 'InstanceId', { value: instance.ref });
    if (deployRole) new CfnOutput(this, 'DeployRoleArn', { value: deployRole.roleArn });
  }
}
