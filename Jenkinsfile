pipeline {
  agent {
    label 'docker-ci'
  }

  triggers {
    githubPush()
  }

  options {
    timestamps()
    disableConcurrentBuilds()
    skipDefaultCheckout(true)
    buildDiscarder(logRotator(numToKeepStr: '20'))
  }

  environment {
    IMAGE_NAME = 'food-backend'
  }

  stages {
    stage('Checkout') {
      steps {
        sh '''
          docker run --rm --user root \
            --volume "$WORKSPACE:/workspace" \
            alpine:3.22 \
            sh -c 'rm -rf /workspace/node_modules /workspace/coverage /workspace/dist /workspace/*.tsbuildinfo'
        '''
        deleteDir()
        checkout scm
        script {
          if (env.GIT_BRANCH && env.GIT_BRANCH != 'origin/dev' && env.GIT_BRANCH != 'dev') {
            error("This CI job accepts only the dev branch. Received: ${env.GIT_BRANCH}")
          }

          env.IMAGE_TAG = sh(
            script: 'git rev-parse --short=12 HEAD',
            returnStdout: true
          ).trim()
          env.IMAGE_REF = "${env.IMAGE_NAME}:${env.IMAGE_TAG}"
          currentBuild.description = env.IMAGE_REF
        }
      }
    }

    stage('Install Dependencies') {
      agent {
        docker {
          image 'oven/bun:1.4.4'
          args '--user root --env HOME=/tmp'
          reuseNode true
        }
      }
      steps {
        sh 'bun install --frozen-lockfile'
      }
    }

    stage('Unit Tests') {
      agent {
        docker {
          image 'oven/bun:1.4.4'
          args '--user root --env HOME=/tmp --env USE_IN_MEMORY_DB=true'
          reuseNode true
        }
      }
      steps {
        sh 'bun run test:ci'
      }
    }

    stage('Type Check') {
      agent {
        docker {
          image 'oven/bun:1.4.4'
          args '--user root --env HOME=/tmp'
          reuseNode true
        }
      }
      steps {
        sh 'bun run typecheck'
      }
    }

    stage('Build Application') {
      agent {
        docker {
          image 'oven/bun:1.4.4'
          args '--user root --env HOME=/tmp'
          reuseNode true
        }
      }
      steps {
        sh 'bun run build'
      }
    }

    stage('Docker Build') {
      steps {
        sh '''
          docker build \
            --file Dockerfile.multistage \
            --tag "$IMAGE_REF" \
            .
        '''
      }
    }

  }

  post {
    success {
      echo "CI completed successfully. Local image: ${env.IMAGE_REF}"
    }
  }
}
