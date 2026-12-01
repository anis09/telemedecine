@description('Container image, for example registry.azurecr.io/rdv-sante:tag')
param containerImage string

@description('Unique environment name')
param environmentName string

@description('MongoDB connection string')
@secure()
param mongoDbUri string

@description('JWT access secret')
@secure()
param jwtAccessSecret string

@description('JWT refresh secret')
@secure()
param jwtRefreshSecret string

@description('Public application origin')
param appUrl string

param location string = resourceGroup().location

resource environment 'Microsoft.App/managedEnvironments@2024-10-02-preview' = {
  name: environmentName
  location: location
  properties: {}
}

resource app 'Microsoft.App/containerApps@2024-10-02-preview' = {
  name: 'rdv-sante'
  location: location
  properties: {
    managedEnvironmentId: environment.id
    configuration: {
      ingress: {
        external: true
        targetPort: 3000
        transport: 'http'
      }
      secrets: [
        { name: 'mongodb-uri', value: mongoDbUri }
        { name: 'jwt-access-secret', value: jwtAccessSecret }
        { name: 'jwt-refresh-secret', value: jwtRefreshSecret }
      ]
    }
    template: {
      containers: [
        {
          name: 'rdv-sante'
          image: containerImage
          env: [
            { name: 'NODE_ENV', value: 'production' }
            { name: 'PORT', value: '3000' }
            { name: 'MONGODB_URI', secretRef: 'mongodb-uri' }
            { name: 'JWT_ACCESS_SECRET', secretRef: 'jwt-access-secret' }
            { name: 'JWT_REFRESH_SECRET', secretRef: 'jwt-refresh-secret' }
            { name: 'APP_URL', value: appUrl }
            { name: 'NEXT_PUBLIC_APP_URL', value: appUrl }
            { name: 'ALLOWED_SOCKET_ORIGINS', value: appUrl }
          ]
          probes: [
            {
              type: 'Readiness'
              httpGet: { path: '/api/health', port: 3000 }
              initialDelaySeconds: 15
              periodSeconds: 10
            }
            {
              type: 'Liveness'
              httpGet: { path: '/api/health', port: 3000 }
              initialDelaySeconds: 30
              periodSeconds: 30
            }
          ]
          resources: { cpu: json('0.5'), memory: '1Gi' }
        }
      ]
      scale: {
        minReplicas: 1
        maxReplicas: 3
      }
    }
  }
}

output fqdn string = app.properties.configuration.ingress.fqdn
